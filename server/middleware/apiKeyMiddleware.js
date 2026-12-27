import ApiKey from "../models/ApiKey.js";
import { decrypt } from "../utils/crypto.js";

export const keyOwner = ({ userId, deviceId }) =>
  userId ? { userId } : { deviceId, userId: null };

export async function attachApiKey(req, res, next) {
  const record = await ApiKey.findOne(keyOwner(req)).sort({ updatedAt: -1 });
  if (!record) {
    return res.status(428).json({ success: false, code: "MISSING_KEY", message: "Add your Gemini key in settings." });
  }
  req.geminiApiKey = decrypt(record);
  next();
}
