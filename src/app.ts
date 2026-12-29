import express from "express";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";

import type { AnalyticsClient } from "./analytics";
import type { Config } from "./config";
import type { Pool } from "./db";
import { HttpError } from "./errors";
import type { PasswordHasher } from "./passwords";
import { authRoutes } from "./routes/auth";
import { runRoutes } from "./routes/runs";

export type AppDeps = {
  pool: Pool;
  config: Config;
  analytics: AnalyticsClient;
  passwords: PasswordHasher;
};

/** Builds the web app from its parts, so tests can hand it fake ones. */
export function createApp(deps: AppDeps) {
  const app = express();
  app.use(helmet());
  app.use(express.json({ limit: "8mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/auth", authRoutes(deps));
  app.use("/runs", runRoutes(deps));

  app.use((_req, _res, next) => {
    next(new HttpError(404, "not_found", "No such route."));
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }

    // Errors raised by the JSON body parser: too big, or not valid JSON.
    const type = (error as { type?: string } | null)?.type;
    if (type === "entity.too.large") {
      res.status(413).json({ error: { code: "payload_too_large", message: "The request body is too large." } });
      return;
    }
    if (type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "invalid_json", message: "The request body is not valid JSON." } });
      return;
    }

    // Anything else is our bug: log the details, tell the caller nothing about them.
    console.error(error);
    res.status(500).json({ error: { code: "internal_error", message: "Something went wrong." } });
  });

  return app;
}
