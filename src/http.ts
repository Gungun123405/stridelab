import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { z } from "zod";

import { HttpError } from "./errors";
import { verifyAccessToken } from "./tokens";

/** Checks request data against a schema. Bad data becomes a 400 that says what is wrong. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 8)
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`);
    throw new HttpError(400, "invalid_request", problems.join("; "));
  }
  return result.data;
}

/** Lets only requests with a valid access token through, and records which user it is. */
export function requireAuth(secret: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const match = /^Bearer (.+)$/.exec(req.get("authorization") ?? "");
    const userId = match ? verifyAccessToken(match[1], secret) : null;
    if (userId === null) {
      throw new HttpError(401, "unauthorized", "Missing, invalid or expired access token.");
    }
    res.locals.userId = userId;
    next();
  };
}

export const currentUserId = (res: Response): number => res.locals.userId as number;
