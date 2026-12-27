import type { Db } from "@/db/db";
import type {
  ActiveRun,
  ActiveRunStatus,
  FinishedRunMeta,
  PauseInterval,
  Point,
  RunStatus,
  SyncStatus,
} from "@/lib/types";

// Every question the app asks the database lives here, so the SQL is in one place.

type RunRow = {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: RunStatus;
  sync_status: SyncStatus;
  recovered: number;
};
type PauseRow = { start_at: number; end_at: number | null };
type PointRow = { t: number; lat: number; lon: number; acc: number | null; speed: number | null };

export class UnfinishedRunExistsError extends Error {
  constructor() {
    super("Finish or discard the current run first.");
  }
}

const toPauses = (rows: PauseRow[]): PauseInterval[] =>
  rows.map((row) => ({ start: row.start_at, end: row.end_at }));

const toPoint = (row: PointRow): Point => ({
  timestamp: row.t,
  latitude: row.lat,
  longitude: row.lon,
  accuracy: row.acc,
  speed: row.speed,
});

// ---------- the run that is being recorded ----------

export async function insertRun(db: Db, run: ActiveRun): Promise<void> {
  try {
    await db.run("INSERT INTO runs (id, started_at, status) VALUES (?, ?, ?)", [
      run.id,
      run.startedAt,
      run.status,
    ]);
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(String(error))) throw new UnfinishedRunExistsError();
    throw error;
  }
}

export async function loadUnfinishedRun(db: Db): Promise<ActiveRun | null> {
  const row = await db.first<RunRow>("SELECT * FROM runs WHERE status <> 'finished'");
  if (!row) return null;

  const pauses = await db.all<PauseRow>(
    "SELECT start_at, end_at FROM pauses WHERE run_id = ? ORDER BY start_at",
    [row.id]
  );
  return {
    id: row.id,
    startedAt: row.started_at,
    status: row.status as ActiveRunStatus,
    pauses: toPauses(pauses),
  };
}

/** Saves a run's status and pauses in one step. A finished run can never be changed back. */
export async function saveActiveRun(db: Db, run: ActiveRun): Promise<void> {
  await db.transaction(async (tx) => {
    const { changes } = await tx.run("UPDATE runs SET status = ? WHERE id = ? AND status <> 'finished'", [
      run.status,
      run.id,
    ]);
    if (changes === 0) throw new Error("This run no longer exists or is already finished.");

    await tx.run("DELETE FROM pauses WHERE run_id = ?", [run.id]);
    for (const pause of run.pauses) {
      await tx.run("INSERT INTO pauses (run_id, start_at, end_at) VALUES (?, ?, ?)", [
        run.id,
        pause.start,
        pause.end,
      ]);
    }
  });
}

export async function finishRun(db: Db, id: string, endedAt: number, recovered: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run("UPDATE pauses SET end_at = ? WHERE run_id = ? AND end_at IS NULL", [endedAt, id]);
    const { changes } = await tx.run(
      "UPDATE runs SET status = 'finished', ended_at = ?, recovered = ? WHERE id = ? AND status <> 'finished'",
      [endedAt, recovered ? 1 : 0, id]
    );
    if (changes === 0) throw new Error("This run no longer exists or is already finished.");
  });
}

/** Deletes a run with its pauses and points. Explicit, so it does not depend on cascade settings. */
export async function deleteRun(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run("DELETE FROM points WHERE run_id = ?", [id]);
    await tx.run("DELETE FROM pauses WHERE run_id = ?", [id]);
    await tx.run("DELETE FROM runs WHERE id = ?", [id]);
  });
}

// ---------- points ----------

/**
 * Stores readings for the run that is recording right now. If no run is recording
 * (it was paused, finished or discarded in the meantime), nothing is stored.
 * A reading with the same run and time as an existing one is ignored.
 */
export async function recordPoints(db: Db, points: Point[]): Promise<number> {
  if (points.length === 0) return 0;

  return db.transaction(async (tx) => {
    let stored = 0;
    for (const point of points) {
      const { changes } = await tx.run(
        `INSERT OR IGNORE INTO points (run_id, t, lat, lon, acc, speed)
         SELECT id, ?, ?, ?, ?, ? FROM runs WHERE status = 'recording'`,
        [point.timestamp, point.latitude, point.longitude, point.accuracy ?? null, point.speed ?? null]
      );
      stored += changes;
    }
    return stored;
  });
}

export async function loadPoints(db: Db, runId: string): Promise<Point[]> {
  const rows = await db.all<PointRow>(
    "SELECT t, lat, lon, acc, speed FROM points WHERE run_id = ? ORDER BY t",
    [runId]
  );
  return rows.map(toPoint);
}

export async function lastPointTime(db: Db, runId: string): Promise<number | null> {
  const row = await db.first<{ last: number | null }>("SELECT MAX(t) AS last FROM points WHERE run_id = ?", [runId]);
  return row?.last ?? null;
}

export async function countPoints(db: Db, runId: string): Promise<number> {
  const row = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM points WHERE run_id = ?", [runId]);
  return row?.n ?? 0;
}

// ---------- finished runs ----------

function toFinished(row: RunRow, pauses: PauseInterval[]): FinishedRunMeta {
  return {
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    status: "finished",
    syncStatus: row.sync_status,
    pauses,
    ...(row.recovered === 1 ? { recovered: true } : {}),
  };
}

export async function loadRun(db: Db, id: string): Promise<FinishedRunMeta | null> {
  const row = await db.first<RunRow>("SELECT * FROM runs WHERE id = ? AND status = 'finished'", [id]);
  if (!row) return null;
  const pauses = await db.all<PauseRow>(
    "SELECT start_at, end_at FROM pauses WHERE run_id = ? ORDER BY start_at",
    [id]
  );
  return toFinished(row, toPauses(pauses));
}

/** Finished runs, newest first. */
export async function listFinishedRuns(db: Db): Promise<FinishedRunMeta[]> {
  const rows = await db.all<RunRow>("SELECT * FROM runs WHERE status = 'finished' ORDER BY started_at DESC");
  if (rows.length === 0) return [];

  const pauseRows = await db.all<PauseRow & { run_id: string }>(
    "SELECT run_id, start_at, end_at FROM pauses ORDER BY start_at"
  );
  const byRun = new Map<string, PauseRow[]>();
  for (const pause of pauseRows) {
    byRun.set(pause.run_id, [...(byRun.get(pause.run_id) ?? []), pause]);
  }
  return rows.map((row) => toFinished(row, toPauses(byRun.get(row.id) ?? [])));
}

// ---------- importing runs saved by the earlier, file-based version ----------

export type ImportedRun = {
  id: string;
  startedAt: number;
  endedAt: number | null;
  status: RunStatus | ActiveRunStatus;
  syncStatus: SyncStatus;
  recovered: boolean;
  pauses: PauseInterval[];
};

/** "exists": already there. "blocked": another unfinished run is in the way. */
export async function importRun(db: Db, run: ImportedRun, points: Point[]): Promise<"imported" | "exists" | "blocked"> {
  return db.transaction(async (tx) => {
    const existing = await tx.first<{ id: string }>("SELECT id FROM runs WHERE id = ?", [run.id]);
    if (existing) return "exists";

    const { changes } = await tx.run(
      `INSERT OR IGNORE INTO runs (id, started_at, ended_at, status, sync_status, recovered)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [run.id, run.startedAt, run.endedAt, run.status, run.syncStatus, run.recovered ? 1 : 0]
    );
    if (changes === 0) return "blocked";

    for (const pause of run.pauses) {
      await tx.run("INSERT INTO pauses (run_id, start_at, end_at) VALUES (?, ?, ?)", [
        run.id,
        pause.start,
        pause.end,
      ]);
    }
    for (const point of points) {
      await tx.run(
        "INSERT OR IGNORE INTO points (run_id, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?)",
        [run.id, point.timestamp, point.latitude, point.longitude, point.accuracy ?? null, point.speed ?? null]
      );
    }
    return "imported";
  });
}
