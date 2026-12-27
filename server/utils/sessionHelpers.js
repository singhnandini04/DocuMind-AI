// Purpose: Builds session titles and enforces each user's 20-session cap.

import mongoose from "mongoose";
import DocumentChunk from "../models/DocumentChunk.js";
import knowledgeStore from "./knowledgeStore.js";
import PendingGuestSession from "../models/PendingGuestSession.js";
import Session from "../models/Session.js";

const MAX_TITLE_LENGTH = 60;

export const generateSessionTitle = (fileNames) => {
  if (!fileNames || fileNames.length === 0) return "Untitled Session";

  // Strip extensions for a cleaner title — "AI Intro.pptx" → "AI Intro"
  const cleanNames = fileNames.map((name) =>
    name.replace(/\.(pdf|docx?|pptx?|txt|png|jpe?g|webp)$/i, "")
  );

  let title = cleanNames.join(" + ");

  if (title.length > MAX_TITLE_LENGTH) {
    title = title.slice(0, MAX_TITLE_LENGTH).trim() + "...";
  }

  return title;
};

// Keep storage bounded without expiring sessions based on age.
const SESSION_LIMIT_PER_USER = 20;

// Keep the session, chunk ownership and source upload consistent on retries.
export async function saveBatch(data, identity, documentIds, pending = null) {
  return mongoose.connection.transaction(async transaction => {
    await knowledgeStore.consumeBatch(data.batchId, identity, transaction);
    const [saved] = await Session.create([data], { session: transaction });
    await DocumentChunk.updateMany(
      { batchId: data.batchId, documentId: { $in: documentIds }, permanent: false },
      { $set: { permanent: true, sessionId: saved._id } },
      { session: transaction }
    );
    if (pending) await PendingGuestSession.deleteOne(
      { _id: pending._id, batchId: data.batchId }, { session: transaction }
    );
    await enforceSessionLimit(data.userId, transaction);
    return saved;
  });
}

async function removeOwned(userId, filter, transaction) {
  const rows = await Session.find({ userId, ...filter }).select("_id").session(transaction).lean();
  const ids = rows.map(row => row._id);
  if (!ids.length) return false;
  await DocumentChunk.deleteMany({ sessionId: { $in: ids } }, { session: transaction });
  await Session.deleteMany({ userId, _id: { $in: ids } }, { session: transaction });
  return true;
}

export function deleteOwnedSession(userId, id) {
  return mongoose.connection.transaction(tx => removeOwned(userId, { _id: id }, tx));
}

export async function enforceSessionLimit(userId, tx) {
  if (!tx) return mongoose.connection.transaction(session => enforceSessionLimit(userId, session));
  const excess = await Session.find({ userId }).sort({ createdAt: -1, _id: -1 })
    .skip(SESSION_LIMIT_PER_USER).select("_id").session(tx).lean();
  if (excess.length) await removeOwned(userId, { _id: { $in: excess.map(s => s._id) } }, tx);
}
