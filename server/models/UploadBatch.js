import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  owner: { type: String, required: true },
  documents: [{ _id: false, id: String, fileName: String, displayName: String,
    mimetype: String, extractedText: String, chunkCount: Number }],
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model("UploadBatch", schema);
