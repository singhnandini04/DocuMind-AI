import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { OAuth2Client } from "google-auth-library";
import mongoose from "mongoose";
import Session from "../models/Session.js";
import DocumentChunk from "../models/DocumentChunk.js";
import UploadBatch from "../models/UploadBatch.js";
import ApiKey from "../models/ApiKey.js";
import { enforceSessionLimit } from "../utils/sessionHelpers.js";
import { createChunks } from "../utils/createChunks.js";

const localFetch = globalThis.fetch;
let db, server, url;
const secret = () => randomBytes(32).toString("hex");
const key = "AQ.test-only";
let embeddings = 0;

before(async () => {
  Object.assign(process.env, {
    JWT_SECRET: secret(), COOKIE_SECRET: secret(), API_KEY_ENCRYPTION_SECRET: secret(),
    KEY_FINGERPRINT_SECRET: secret(), GOOGLE_CLIENT_ID: "test-client", NODE_ENV: "test",
    SERVE_CLIENT: "false", GROQ_API_KEY: "", CLIENT_URL: "http://localhost:5173", TRUST_PROXY_HOPS: "0",
  });
  db = await MongoMemoryReplSet.create({
    binary: { downloadDir: resolve("node_modules/.cache/mongodb-binaries") },
    replSet: { count: 1, ip: "127.0.0.1" },
  });
  await mongoose.connect(db.getUri());
  const { app } = await import("../app.js");
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port;
  globalThis.fetch = async (path, options) => {
    if (path.endsWith("/models")) return Response.json({});
    if (path.endsWith(":batchEmbedContents")) {
      embeddings++;
      const { requests } = JSON.parse(options.body);
      return Response.json({ embeddings: requests.map((_, i) => ({ values: Array(768).fill(i + 1) })) });
    }
    if (path.endsWith(":generateContent")) {
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Sample summary. ".repeat(10) }] } }] });
    }
    throw new Error("Unexpected upstream call");
  };
});

after(async () => {
  globalThis.fetch = localFetch;
  server?.close();
  await mongoose.disconnect();
  await db?.stop();
});

function browser() {
  let cookie = "";
  let token = "";
  return {
    get cookie() { return cookie; },
    set cookie(value) { cookie = value; },
    logout() { token = ""; },
    async request(path, data, expected = 200, method = data ? "POST" : "GET") {
      const headers = {};
      if (cookie) headers.Cookie = cookie;
      if (token) headers.Authorization = "Bearer " + token;
      if (data && !(data instanceof FormData)) headers["Content-Type"] = "application/json";
      const res = await localFetch(url + "/api" + path, {
        method, headers, body: data instanceof FormData ? data : JSON.stringify(data),
      });
      if (res.headers.has("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
      const payload = await res.json();
      assert.equal(res.status, expected, path + " " + (payload.message || ""));
      if (payload.token) token = payload.token;
      return payload;
    },
    async setup() {
      await this.request("/apikey/status");
      await this.request("/apikey", { apiKey: key });
    },
    async upload(text = "Vector retrieval test. ".repeat(600)) {
      const form = new FormData();
      form.append("files", new Blob([text], { type: "text/plain" }), "notes.txt");
      return this.request("/upload", form);
    },
  };
}

function mockIdentity(t) {
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({ audience, idToken }) => {
    assert.equal(audience, "test-client");
    return { getPayload: () => ({ sub: idToken, email_verified: true, name: "Reader", email: idToken + "@example.org" }) };
  });
}

test("signed device receipts persist and invalid cookies are replaced", async () => {
  const b = browser();
  const first = await b.request("/apikey/status");
  assert.ok(first.deviceReceipt);
  assert.match(b.cookie, /^documind_device_id=s%3A/);
  assert.equal((await b.request("/apikey/status")).deviceReceipt, first.deviceReceipt);
  b.cookie = "documind_device_id=invalid";
  assert.notEqual((await b.request("/apikey/status")).deviceReceipt, first.deviceReceipt);
});

test("Google audience is required and account keys remain private on a shared device", async t => {
  mockIdentity(t);
  const b = browser();
  await b.setup();
  const { user } = await b.request("/auth/google", { credential: "alpha" });
  assert.ok((await b.request("/apikey/status")).hasKey);
  b.logout();
  assert.equal((await b.request("/apikey/status")).hasKey, false);
  await b.request("/apikey", undefined, 200, "DELETE");
  await b.request("/auth/google", { credential: "beta" });
  assert.equal((await b.request("/apikey/status")).hasKey, false);
  assert.equal(await ApiKey.countDocuments({ userId: user.id }), 1);
  delete process.env.GOOGLE_CLIENT_ID;
  try { await b.request("/auth/google", { credential: "gamma" }, 503); }
  finally { process.env.GOOGLE_CLIENT_ID = "test-client"; }
});

test("only the owner can use a batch, save it or delete the resulting vectors", async t => {
  mockIdentity(t);
  const a = browser(), b = browser();
  await a.setup();
  await b.setup();
  await a.request("/auth/google", { credential: "owner" });
  await b.request("/auth/google", { credential: "other" });
  const start = embeddings;
  await a.upload();
  await a.upload();
  const { batchId, files } = await a.upload();
  const ids = files.map(file => file.id);
  const chunks = await DocumentChunk.find({ batchId }).sort({ chunkIndex: 1 });
  assert.deepEqual(chunks.map(c => c.embedding[0]), [1, 2, 3]);
  assert.equal(embeddings - start, 1);
  const selection = { batchId, selectedDocumentIds: ids, type: "notes", question: "Topic?" };
  await b.request("/ai/chat", selection, 404);
  await b.request("/ai/generate", selection, 400);
  await b.request("/sessions", { batchId, documentIds: ids }, 404);
  await a.request("/ai/generate", selection);
  const { session } = await a.request("/sessions", { batchId, documentIds: ids }, 201);
  assert.equal(await UploadBatch.countDocuments({ _id: batchId }), 0);
  await a.request("/ai/chat-from-session", { sessionId: session.id, question: "Topic?", selectedFileNames: [] }, 400);
  await b.request("/sessions/" + session.id, undefined, 404, "DELETE");
  assert.equal(await DocumentChunk.countDocuments({ sessionId: session.id }), 3);
  await a.request("/sessions/" + session.id, undefined, 200, "DELETE");
  assert.equal(await DocumentChunk.countDocuments({ batchId }), 0);
});

test("guest progress is device-bound and can be converted once after sign-in", async t => {
  mockIdentity(t);
  const guest = browser(), other = browser();
  await guest.setup();
  const { batchId, files } = await guest.upload("Guest notes for the weekly meeting.");
  const progress = { batchId, documents: files, selectedIds: files.map(f => f.id) };
  await other.request("/guest-session", progress, 404);
  await guest.request("/guest-session", progress);
  await guest.request("/auth/google", { credential: "guest" });
  const { session } = await guest.request("/guest-session/convert", {}, 201);
  await guest.request("/guest-session/convert", {}, 404);
  assert.equal(await DocumentChunk.countDocuments({ sessionId: session.id }), 1);
});

test("the 20-session cap removes the oldest session and its chunks", async () => {
  const userId = new mongoose.Types.ObjectId();
  const rows = await Session.insertMany(Array.from({ length: 21 }, (_, i) => ({
    userId, documents: [], title: String(i), createdAt: new Date(1000 * i),
  })));
  await DocumentChunk.create({ sessionId: rows[0]._id, permanent: true, batchId: "old",
    documentId: "old", chunkIndex: 0, text: "old", embedding: [1], fileName: "a.txt", mimetype: "text/plain" });
  await enforceSessionLimit(userId);
  assert.equal(await Session.countDocuments({ userId }), 20);
  assert.equal(await DocumentChunk.countDocuments({ sessionId: rows[0]._id }), 0);
});

test("a failed vector write reports unavailable search", async t => {
  const b = browser();
  await b.setup();
  t.mock.method(DocumentChunk, "insertMany", async () => { throw new Error("Test write failure"); });
  const upload = await b.upload("This document simulates unavailable vector storage.");
  assert.equal(upload.hasEmbeddingIssues, true);
  assert.equal(upload.files[0].embeddingReady, false);
});

test("chunk boundaries do not duplicate the final overlap", () => {
  assert.deepEqual(createChunks("   "), []);
  assert.deepEqual(createChunks("x".repeat(11700)).map(s => s.length), [6000, 5900]);
});

test("fresh and saved chat constrain vector filters and persist only authorized messages", async t => {
  mockIdentity(t);
  const b = browser();
  await b.setup();
  await b.request("/auth/google", { credential: "chat-owner" });
  const { batchId, files } = await b.upload("Chat scope integration test for search and citations.");
  const [doc] = files;
  const filters = [];
  t.mock.method(DocumentChunk, "aggregate", async pipeline => {
    const filter = pipeline[0].$vectorSearch.filter;
    filters.push(filter);
    return DocumentChunk.find(filter).lean();
  });
  const question = "Which files are included?";
  const fresh = await b.request("/ai/chat", { batchId, selectedDocumentIds: [doc.id], question });
  assert.deepEqual(fresh.sources, ["notes.txt"]);
  assert.equal(filters[0].batchId, batchId);
  assert.deepEqual(filters[0].documentId.$in, [doc.id]);
  const { session } = await b.request("/sessions", { batchId, documentIds: [doc.id] }, 201);
  const sessionId = session.id;
  await b.request("/ai/chat-from-session", { sessionId, question, selectedFileNames: ["notes.txt"] });
  assert.equal(String(filters[1].sessionId), sessionId);
  assert.deepEqual(filters[1].fileName.$in, ["notes.txt"]);
  assert.equal((await b.request("/sessions/" + sessionId)).session.chatHistory.length, 2);
  await b.request("/ai/chat", { batchId, selectedDocumentIds: [doc.id], question }, 404);
});

test("discarding guest work removes the temporary documents and associated vectors", async () => {
  const b = browser();
  await b.setup();
  const { batchId, files } = await b.upload("Discard this temporary guest upload immediately.");
  await b.request("/guest-session", { batchId, documents: files });
  await b.request("/guest-session", undefined, 200, "DELETE");
  assert.equal(await UploadBatch.countDocuments({ _id: batchId }), 0);
  assert.equal(await DocumentChunk.countDocuments({ batchId }), 0);
});

test("unavailable verification does not store an unchecked key", async t => {
  const b = browser();
  await b.request("/apikey/status");
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Simulated offline provider"); });
  await b.request("/apikey", { apiKey: key }, 503);
  assert.equal((await b.request("/apikey/status")).hasKey, false);
});

test("readiness and browser access controls", async () => {
  const ready = await localFetch(url + "/health/ready");
  assert.equal(ready.status, 200);
  const blocked = await localFetch(url + "/api/apikey/status", { headers: { Origin: "https://untrusted.invalid" } });
  assert.equal(blocked.status, 403);
  const status = await localFetch(url + "/api/apikey/status");
  assert.equal(status.headers.get("cache-control"), "no-store");
  const expired = await localFetch(url + "/api/apikey/status", { headers: { Authorization: "Bearer expired" } });
  assert.equal(expired.status, 401);
  assert.equal((await expired.json()).code, "AUTH_REQUIRED");
});
