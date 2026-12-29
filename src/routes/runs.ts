import { Router } from "express";

import type { AppDeps } from "../app";
import { HttpError } from "../errors";
import { currentUserId, parse, requireAuth } from "../http";
import { deleteRun, getRun, getRunPoints, insertRun, listRuns } from "../repos/runs";
import { analyzeAndStore } from "../runService";
import { runBodySchema, uuidSchema } from "../validation";

export function runRoutes({ pool, config, analytics }: AppDeps): Router {
  const router = Router();
  router.use(requireAuth(config.jwtAccessSecret));

  const runId = (value: unknown) => parse(uuidSchema, value).toLowerCase();

  // PUT, not POST: the phone chooses the id, so repeating the same upload is harmless.
  router.put("/:id", async (req, res) => {
    const id = runId(req.params.id);
    const userId = currentUserId(res);
    const body = parse(runBodySchema, req.body);

    const outcome = await insertRun(pool, userId, id, body);
    if (outcome === "taken") {
      throw new HttpError(409, "run_id_taken", "This run id is already in use.");
    }
    if (outcome === "created") {
      await analyzeAndStore(pool, analytics, id, body.points);
    }

    const run = await getRun(pool, userId, id);
    res.status(outcome === "created" ? 201 : 200).json({ run });
  });

  router.get("/", async (_req, res) => {
    res.json({ runs: await listRuns(pool, currentUserId(res)) });
  });

  router.get("/:id", async (req, res) => {
    const run = await getRun(pool, currentUserId(res), runId(req.params.id));
    if (!run) throw new HttpError(404, "not_found", "Run not found.");
    res.json({ run });
  });

  router.get("/:id/points", async (req, res) => {
    const points = await getRunPoints(pool, currentUserId(res), runId(req.params.id));
    if (!points) throw new HttpError(404, "not_found", "Run not found.");
    res.json({ points });
  });

  // Try the analysis again, for a run whose analysis is still pending.
  router.post("/:id/analysis", async (req, res) => {
    const userId = currentUserId(res);
    const id = runId(req.params.id);
    const points = await getRunPoints(pool, userId, id);
    if (!points) throw new HttpError(404, "not_found", "Run not found.");

    await analyzeAndStore(pool, analytics, id, points);
    res.json({ run: await getRun(pool, userId, id) });
  });

  router.delete("/:id", async (req, res) => {
    const deleted = await deleteRun(pool, currentUserId(res), runId(req.params.id));
    if (!deleted) throw new HttpError(404, "not_found", "Run not found.");
    res.status(204).end();
  });

  return router;
}
