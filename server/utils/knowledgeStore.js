import UploadBatch from "../models/UploadBatch.js";
import { retrieveRelevantChunks, retrieveRelevantChunksPerDocument } from "./retrieveChunks.js";

const ownerOf = ({ userId, deviceId }) => {
  if (userId) return "user:" + userId;
  if (deviceId) return "guest:" + deviceId;
  throw new Error("Missing upload owner");
};

const knowledgeStore = {
  async addBatch(batchId, documents, identity) {
    await UploadBatch.create({
      _id: batchId, owner: ownerOf(identity), documents,
      expiresAt: new Date(Date.now() + 86400000),
    });
  },

  async getBatch(batchId, identity, includeText = true) {
    if (typeof batchId !== "string" || !batchId) return [];
    const batch = await UploadBatch.findOne({
      _id: batchId, owner: ownerOf(identity), expiresAt: { $gt: new Date() },
    }).select(includeText ? "documents" : "-documents.extractedText").lean();
    return batch?.documents ?? [];
  },

  async consumeBatch(batchId, identity, transaction) {
    const result = await UploadBatch.deleteOne({
      _id: batchId, owner: ownerOf(identity), expiresAt: { $gt: new Date() },
    }, { session: transaction });
    if (result.deletedCount !== 1) throw new Error("Upload no longer available");
  },

  async retrieveContext(batchId, selectedIds = [], query = "", apiKey = "", options = { k: 6 }) {
    if (!batchId || !selectedIds.length || !query || !apiKey) return [];

    if (selectedIds.length > 1) {
      const kPerDoc = Math.max(2, Math.ceil((options.k || 6) / selectedIds.length));
      const docFilters = selectedIds.map((id) => ({ batchId, documentId: id }));
      return retrieveRelevantChunksPerDocument(docFilters, query, apiKey, kPerDoc);
    }

    const filter = { batchId, documentId: { $in: selectedIds } };

    return retrieveRelevantChunks(filter, query, apiKey, options.k || 6);
  }
};

export default knowledgeStore;
