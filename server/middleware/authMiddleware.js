import jwt from "jsonwebtoken";

export function requireAuth(req, res, next) {
  try {
    const match = /^Bearer ([^ ]+)$/.exec(req.headers.authorization || "");
    const { userId } = jwt.verify(match?.[1], process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)) throw new Error();
    req.userId = userId;
  } catch {
    return res.status(401).json({ success: false, code: "AUTH_REQUIRED", message: "Please sign in again." });
  }
  next();
}

export const optionalAuth = (req, res, next) =>
  req.headers.authorization === undefined ? next() : requireAuth(req, res, next);
