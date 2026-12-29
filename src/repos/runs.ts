import { execute, firstRow, isDuplicateKeyError, parseJson, rows, withTransaction } from "../db";
import type { Pool } from "../db";
import type { PointBody, RunBody } from "../validation";

export type AnalysisStatus = "pending" | "done" | "failed";

export type RunRecord = {
  id: string;
  startedAt: number;
  endedAt: number;
  pauses: { start: number; end: number }[];
  pointCount: number;
  analysisStatus: AnalysisStatus;
  analysis: unknown;
  uploadedAt: string;
};

type RunRow = {
  id: string;
  started_at: number;
  ended_at: number;
  pauses: unknown;
  point_count: number;
  analysis_status: AnalysisStatus;
  analysis: unknown;
  uploaded_at: Date | string;
};

const COLUMNS = "id, started_at, ended_at, pauses, point_count, analysis_status, analysis, uploaded_at";
const POINT_CHUNK = 1000;
const LIST_LIMIT = 200;

function toRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    startedAt: Number(row.started_at),
    endedAt: Number(row.ended_at),
    pauses: parseJson(row.pauses),
    pointCount: row.point_count,
    analysisStatus: row.analysis_status,
    analysis: row.analysis === null ? null : parseJson(row.analysis),
    uploadedAt: new Date(row.uploaded_at).toISOString(),
  };
}

export type InsertOutcome = "created" | "exists" | "taken";

/**
 * Stores a run and its points together, or not at all.
 * "exists": this user already uploaded this id (a safe repeat). "taken": the id belongs to someone else.
 */
export async function insertRun(pool: Pool, userId: number, id: string, run: RunBody): Promise<InsertOutcome> {
  try {
    await withTransaction(pool, async (tx) => {
      await tx.execute("INSERT INTO runs (id, user_id, started_at, ended_at, pauses, point_count) VALUES (?, ?, ?, ?, ?, ?)", [
        id,
        userId,
        run.startedAt,
        run.endedAt,
        JSON.stringify(run.pauses),
        run.points.length,
      ]);

      for (let start = 0; start < run.points.length; start += POINT_CHUNK) {
        const chunk = run.points.slice(start, start + POINT_CHUNK);
        const values = chunk.map((p) => [id, p.timestamp, p.latitude, p.longitude, p.accuracy ?? null, p.speed ?? null]);
        await tx.query("INSERT INTO run_points (run_id, t, lat, lon, acc, speed) VALUES ?", [values]);
      }
    });
    return "created";
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const owner = await firstRow<{ user_id: number }>(pool, "SELECT user_id FROM runs WHERE id = ?", [id]);
    return owner && Number(owner.user_id) === userId ? "exists" : "taken";
  }
}

export async function getRun(pool: Pool, userId: number, id: string): Promise<RunRecord | null> {
  const row = await firstRow<RunRow>(pool, `SELECT ${COLUMNS} FROM runs WHERE id = ? AND user_id = ?`, [id, userId]);
  return row ? toRecord(row) : null;
}

/** The newest runs first. */
export async function listRuns(pool: Pool, userId: number): Promise<RunRecord[]> {
  const found = await rows<RunRow>(
    pool,
    `SELECT ${COLUMNS} FROM runs WHERE user_id = ? ORDER BY started_at DESC LIMIT ${LIST_LIMIT}`,
    [userId]
  );
  return found.map(toRecord);
}

export async function getRunPoints(pool: Pool, userId: number, id: string): Promise<PointBody[] | null> {
  const run = await firstRow<{ id: string }>(pool, "SELECT id FROM runs WHERE id = ? AND user_id = ?", [id, userId]);
  if (!run) return null;

  const found = await rows<{ t: number; lat: number; lon: number; acc: number | null; speed: number | null }>(
    pool,
    "SELECT t, lat, lon, acc, speed FROM run_points WHERE run_id = ? ORDER BY t",
    [id]
  );
  return found.map((p) => ({
    timestamp: Number(p.t),
    latitude: p.lat,
    longitude: p.lon,
    accuracy: p.acc,
    speed: p.speed,
  }));
}

export async function setAnalysis(pool: Pool, id: string, status: AnalysisStatus, analysis: unknown): Promise<void> {
  await execute(pool, "UPDATE runs SET analysis_status = ?, analysis = ? WHERE id = ?", [
    status,
    analysis === null ? null : JSON.stringify(analysis),
    id,
  ]);
}

export async function deleteRun(pool: Pool, userId: number, id: string): Promise<boolean> {
  return withTransaction(pool, async (tx) => {
    const owned = await firstRow<{ id: string }>(tx, "SELECT id FROM runs WHERE id = ? AND user_id = ? FOR UPDATE", [id, userId]);
    if (!owned) return false;
    await execute(tx, "DELETE FROM run_points WHERE run_id = ?", [id]);
    await execute(tx, "DELETE FROM runs WHERE id = ?", [id]);
    return true;
  });
}
