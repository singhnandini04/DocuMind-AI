import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

export function validateConfig(env = process.env) {
  if (env.PORT !== undefined && (!/^\d{1,5}$/.test(env.PORT) || Number(env.PORT) > 65535)) {
    throw new Error("PORT must be a valid TCP port.");
  }
  const secrets = ["JWT_SECRET", "COOKIE_SECRET", "API_KEY_ENCRYPTION_SECRET", "KEY_FINGERPRINT_SECRET"];
  const required = ["MONGO_URI", "GOOGLE_CLIENT_ID", ...secrets];
  if (env.NODE_ENV === "production") required.push("CLIENT_URL");
  const missing = required.filter(name => !env[name]?.trim());
  if (missing.length) throw new Error("Missing settings: " + missing.join(", "));
  if (secrets.some(name => env[name].length < 32) ||
      new Set(secrets.map(name => env[name])).size !== secrets.length) {
    throw new Error("Set a different random secret of at least 32 characters for each secret setting.");
  }
  if (env.GEMINI_MODELS !== undefined) {
    const models = env.GEMINI_MODELS.split(",").map(m => m.trim());
    if (models.some(m => !/^[a-zA-Z0-9._-]+$/.test(m)) || new Set(models).size !== models.length) {
      throw new Error("GEMINI_MODELS must contain distinct model names.");
    }
  }
  if (env.CLIENT_URL) {
    const url = new URL(env.CLIENT_URL);
    if (url.origin !== env.CLIENT_URL || !["http:", "https:"].includes(url.protocol) ||
        (env.NODE_ENV === "production" && url.protocol !== "https:")) {
      throw new Error("Use an exact CLIENT_URL origin without a trailing slash and HTTPS in production.");
    }
  }
  if (!/^[0-9]$/.test(env.TRUST_PROXY_HOPS ?? "0")) throw new Error("Invalid TRUST_PROXY_HOPS");
}
