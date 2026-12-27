// Start the production entry point on loopback with a disposable local database.
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const db = await MongoMemoryReplSet.create({
  binary: { downloadDir: resolve("node_modules/.cache/mongodb-binaries") },
  replSet: { count: 1, ip: "127.0.0.1" },
});
let listener;
try {
  Object.assign(process.env, {
    NODE_ENV: "production", HOST: "127.0.0.1", PORT: "0", TRUST_PROXY_HOPS: "0",
    MONGO_URI: db.getUri(), SERVE_CLIENT: "true", CLIENT_URL: "https://app.example.org",
    GOOGLE_CLIENT_ID: "smoke-test", GROQ_API_KEY: "",
  });
  for (const name of ["COOKIE_SECRET", "JWT_SECRET", "KEY_FINGERPRINT_SECRET", "API_KEY_ENCRYPTION_SECRET"]) {
    process.env[name] = randomBytes(32).toString("hex");
  }
  listener = (await import("../server.js")).server;
  if (!listener.listening) await once(listener, "listening");
  const base = "http://127.0.0.1:" + listener.address().port;
  const get = async path => {
    const res = await fetch(base + path, { redirect: "error" });
    assert.equal(res.status, 200, path);
    return res;
  };
  const home = await get("/");
  assert.ok(home.headers.has("content-security-policy"));
  const page = await home.text();
  assert.match(page, /Nandini Singh/);
  const script = page.match(/src="(\/assets\/index-[^"]+\.js)"/);
  assert.ok(script);
  assert.match((await get(script[1])).headers.get("content-type"), /javascript/);
  assert.match((await get("/sw.js")).headers.get("content-type"), /javascript/);
  assert.equal((await (await get("/manifest.webmanifest")).json()).name, "DocuMind AI");
  assert.equal((await (await get("/health/ready")).json()).ready, true);
  const status = await get("/api/apikey/status");
  const cookie = status.headers.get("set-cookie");
  for (const flag of ["HttpOnly", "Secure", "SameSite=Lax"]) assert.ok(cookie.includes(flag));
  assert.equal((await status.json()).hasKey, false);
  console.log("Production smoke passed: client, PWA, database readiness, security headers and guest cookie.");
} finally {
  if (listener) await new Promise(resolve => listener.close(resolve));
  await mongoose.disconnect();
  await db.stop();
}
