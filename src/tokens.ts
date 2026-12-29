import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

const ISSUER = "stridelab";

/**
 * The access token is a short-lived signed note saying "this is user N".
 * Anyone holding the secret can verify it without asking the database.
 */
export function signAccessToken(userId: number, secret: string, ttlSeconds: number): string {
  return jwt.sign({}, secret, {
    algorithm: "HS256",
    subject: String(userId),
    issuer: ISSUER,
    expiresIn: ttlSeconds,
  });
}

/** Returns the user id, or null for anything that is not a valid, unexpired token of ours. */
export function verifyAccessToken(token: string, secret: string): number | null {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"], issuer: ISSUER });
    if (typeof payload === "string" || typeof payload.sub !== "string") return null;
    const id = Number(payload.sub);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * A refresh token is a random secret, not a signed note: it only works if its hash is in
 * the database, which means it can be revoked at any time.
 */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRefreshToken(token) };
}
