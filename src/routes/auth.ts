import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import type { AppDeps } from "../app";
import { issueTokens } from "../auth";
import { HttpError } from "../errors";
import { currentUserId, parse, requireAuth } from "../http";
import { hashRefreshToken, newRefreshToken, signAccessToken } from "../tokens";
import { rotateRefreshToken, revokeRefreshToken } from "../repos/refreshTokens";
import { createUser, EmailTakenError, findUserByEmail, findUserById } from "../repos/users";
import { credentialsSchema, refreshBodySchema } from "../validation";

export function authRoutes({ pool, config, passwords }: AppDeps): Router {
  const router = Router();

  // Slows down password guessing: only a few attempts per address every 15 minutes.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authRateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "rate_limited", message: "Too many attempts. Try again later." } },
  });

  // Used when the email is unknown, so "no such user" takes as long as "wrong password".
  let dummyHash: Promise<string> | null = null;
  const getDummyHash = () => (dummyHash ??= passwords.hash("not-a-real-password"));

  router.post("/register", limiter, async (req, res) => {
    const { email, password } = parse(credentialsSchema, req.body);
    const passwordHash = await passwords.hash(password);

    let userId: number;
    try {
      userId = await createUser(pool, email, passwordHash);
    } catch (error) {
      if (error instanceof EmailTakenError) {
        throw new HttpError(409, "email_taken", "An account with this email already exists.");
      }
      throw error;
    }

    res.status(201).json({ user: { id: userId, email }, ...(await issueTokens(pool, config, userId)) });
  });

  router.post("/login", limiter, async (req, res) => {
    const { email, password } = parse(credentialsSchema, req.body);
    const user = await findUserByEmail(pool, email);

    const ok = await passwords.verify(password, user ? user.password_hash : await getDummyHash());
    if (!user || !ok) {
      // The same answer for "no such email" and "wrong password": do not reveal which accounts exist.
      throw new HttpError(401, "invalid_credentials", "Invalid email or password.");
    }

    res.json({ user: { id: user.id, email: user.email }, ...(await issueTokens(pool, config, user.id)) });
  });

  router.post("/refresh", async (req, res) => {
    const { refreshToken } = parse(refreshBodySchema, req.body);
    const next = newRefreshToken();

    const userId = await rotateRefreshToken(pool, hashRefreshToken(refreshToken), next.hash, config.refreshTokenTtlDays);
    if (userId === null) {
      throw new HttpError(401, "invalid_refresh_token", "This login has expired. Please log in again.");
    }

    res.json({
      tokenType: "Bearer",
      accessToken: signAccessToken(userId, config.jwtAccessSecret, config.accessTokenTtlSeconds),
      refreshToken: next.token,
      expiresIn: config.accessTokenTtlSeconds,
    });
  });

  router.post("/logout", async (req, res) => {
    const { refreshToken } = parse(refreshBodySchema, req.body);
    await revokeRefreshToken(pool, hashRefreshToken(refreshToken));
    res.status(204).end();
  });

  router.get("/me", requireAuth(config.jwtAccessSecret), async (_req, res) => {
    const user = await findUserById(pool, currentUserId(res));
    if (!user) throw new HttpError(401, "unauthorized", "This account no longer exists.");
    res.json({ user: { id: user.id, email: user.email } });
  });

  return router;
}
