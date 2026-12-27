import { randomUUID, createHash } from "node:crypto";

const COOKIE = "documind_device_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function assignDeviceId(req, res, next) {
  const id = req.signedCookies?.[COOKIE];
  if (typeof id === "string" && UUID.test(id)) {
    req.deviceId = id;
  } else {
    req.deviceId = randomUUID();
    res.cookie(COOKIE, req.deviceId, {
      signed: true, httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production", maxAge: 365 * 86400000,
    });
  }
  next();
}

// A browser can compare receipts without learning the cookie value.
export const deviceReceipt = id => createHash("sha256").update(id).digest("hex");
