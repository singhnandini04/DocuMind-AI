// Purpose: Stages and converts guest sessions for signed-in users.

import PendingGuestSession from "../models/PendingGuestSession.js";
import mongoose from "mongoose";
import UploadBatch from "../models/UploadBatch.js";
import DocumentChunk from "../models/DocumentChunk.js";
import knowledgeStore from "../utils/knowledgeStore.js";
import { generateSessionTitle, saveBatch } from "../utils/sessionHelpers.js";

export const saveGuestSession = async (req, res) => {
  try {
    if (req.userId) {
      // Logged-in users already get real sessions — nothing to stage.
      return res.status(200).json({ success: true, skipped: true });
    }

    const { documents, selectedIds, batchId, chatHistory, cachedResults } = req.body;

    if (!Array.isArray(documents) || documents.length === 0) {
      return res.status(400).json({ success: false, message: "No documents provided." });
    }

    const batch = await knowledgeStore.getBatch(batchId, req, false);
    if (!batch.length || documents.length !== batch.length ||
        (selectedIds !== undefined && (!Array.isArray(selectedIds) || selectedIds.some(id => !batch.some(doc => doc.id === id)))) ||
        !batch.every(doc => documents.some(input => input?.id === doc.id))) {
      return res.status(404).json({ success: false, message: "Upload expired or unavailable." });
    }
    await PendingGuestSession.findOneAndUpdate(
      { deviceId: req.deviceId },
      {
        $set: {
          documents: batch.map(({ id, fileName, displayName, mimetype, chunkCount }) => ({ id, fileName, displayName, mimetype, chunkCount })),
          selectedIds: Array.isArray(selectedIds) ? selectedIds : [],
          batchId: batchId || null,
          chatHistory: Array.isArray(chatHistory) ? chatHistory : [],
          cachedResults: Array.isArray(cachedResults) ? cachedResults : [],
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Save Guest Session Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to save progress." });
  }
};

export const getGuestSession = async (req, res) => {
  try {
    const pending = await PendingGuestSession.findOne({ deviceId: req.deviceId }).lean();
    if (!pending || !(await knowledgeStore.getBatch(pending.batchId, { deviceId: req.deviceId }, false)).length) {
      return res.status(200).json({ success: true, session: null });
    }
    return res.status(200).json({
      success: true,
      session: {
        documents: pending.documents,
        selectedIds: pending.selectedIds,
        batchId: pending.batchId,
        chatHistory: pending.chatHistory,
        cachedResults: pending.cachedResults,
      },
    });
  } catch (error) {
    console.error("Get Guest Session Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch progress." });
  }
};

export const clearGuestSession = async (req, res) => {
  try {
    await mongoose.connection.transaction(async session => {
      const pending = await PendingGuestSession.findOneAndDelete({ deviceId: req.deviceId }, { session });
      if (!pending?.batchId) return;
      const removed = await UploadBatch.deleteOne({
        _id: pending.batchId, owner: "guest:" + req.deviceId,
      }, { session });
      if (removed.deletedCount) await DocumentChunk.deleteMany({
        batchId: pending.batchId, permanent: false,
      }, { session });
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Clear Guest Session Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to clear progress." });
  }
};

// SECURITY NOTE: reads the pending record by deviceId (not by any
// value the client sends), and requireAuth guarantees req.userId is
// a genuine logged-in user — so this can never attach someone else's
// staged documents to your account.
export const convertGuestSession = async (req, res) => {
  try {
    const userId = req.userId;
    const pending = await PendingGuestSession.findOne({ deviceId: req.deviceId });

    if (!pending || !pending.documents || pending.documents.length === 0) {
      return res.status(404).json({ success: false, message: "No previous guest session found." });
    }

    if (!pending.batchId) {
      await PendingGuestSession.deleteOne({ deviceId: req.deviceId });
      return res.status(410).json({
        success: false,
        message: "Your previous session has expired and can no longer be restored.",
      });
    }

    const batchDocuments = await knowledgeStore.getBatch(pending.batchId, { deviceId: req.deviceId });
    const idSet = new Set(pending.documents.map((d) => d.id));
    const matchedDocuments = batchDocuments.filter((doc) => idSet.has(doc.id));

    if (matchedDocuments.length === 0) {
      await PendingGuestSession.deleteOne({ deviceId: req.deviceId });
      return res.status(410).json({
        success: false,
        message: "Your previous session has expired and can no longer be restored.",
      });
    }

    const title = generateSessionTitle(matchedDocuments.map((d) => d.fileName));

    // Rebuild the same two structures updateSessionResponse() normally
    // fills in over time — the legacy single-slot "full session"
    // response, and the scoped-by-file-selection array — so whatever
    // Summary/Notes/Explain the guest already generated shows up
    // immediately, exactly as it looked before they logged in.
    const allFileNames = matchedDocuments.map((d) => d.fileName).sort();
    const responses = { summary: {}, notes: {}, explain: {} };
    const scopedResponses = [];

    (pending.cachedResults || []).forEach((entry) => {
      if (!entry.type || !entry.result) return;

      const fileNames =
        entry.sourceFileNames && entry.sourceFileNames.length > 0
          ? entry.sourceFileNames
          : allFileNames;
      const sortedFileNames = [...fileNames].sort();
      const isFullScope = JSON.stringify(sortedFileNames) === JSON.stringify(allFileNames);

      const responseData = {
        result: entry.result,
        generatedAt: new Date(),
        tokenBudget: null,
        glossary: entry.glossary || [],
      };

      if (isFullScope) {
        responses[entry.type] = responseData;
      }

      scopedResponses.push({
        type: entry.type,
        fileNames: sortedFileNames,
        ...responseData,
      });
    });

    const session = await saveBatch({
      userId,
      title,
      titleSource: "fallback",
      batchId: pending.batchId || null,
      documents: matchedDocuments.map((doc) => ({
        fileName: doc.fileName,
        displayName: doc.displayName || doc.fileName,
        mimetype: doc.mimetype,
        extractedText: doc.extractedText,
        chunkCount: doc.chunkCount || (doc.chunks ? doc.chunks.length : 0),
      })),
      responses,
      scopedResponses,
      chatHistory: pending.chatHistory || [],
    }, { deviceId: req.deviceId }, matchedDocuments.map(doc => doc.id), pending);


    return res.status(201).json({
      success: true,
      session: { id: session._id, title: session.title },
    });
  } catch (error) {
    console.error("Convert Guest Session Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to save your previous session." });
  }
};
