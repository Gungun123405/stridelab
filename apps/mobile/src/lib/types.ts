// Shapes shared by the whole app. They mirror the Python analytics models, so a
// recorded run can be sent to the service without surprises.

/** One GPS reading. Times are Unix milliseconds in UTC, like the recorder's file. */
export type Point = {
  latitude: number;
  longitude: number;
  timestamp: number;
  elevation?: number | null;
  accuracy?: number | null;
  speed?: number | null;
};

/**
 * "interrupted" means the app was killed mid-run. Such a run must never
 * silently become a finished one: the user decides to recover or discard it.
 */
export type RunStatus = "recording" | "paused" | "interrupted" | "finished";

/** Progress of uploading a run to the backend (used from Stage 6). */
export type SyncStatus = "pending" | "uploading" | "synced" | "failed";

export type Run = {
  /** Created on the phone when the run starts, so a retried upload can never duplicate it. */
  id: string;
  startedAt: number;
  endedAt: number | null;
  status: RunStatus;
  syncStatus: SyncStatus;
  /** True when the user chose to keep a run that was interrupted by a crash or kill. */
  recovered?: boolean;
};

/** A stretch of time the user paused. `end` is null while the pause is still going on. */
export type PauseInterval = { start: number; end: number | null };

export type ActiveRunStatus = "recording" | "paused" | "interrupted";

/** The run that is being recorded right now. Saved to disk, so it survives the app being killed. */
export type ActiveRun = {
  id: string;
  startedAt: number;
  status: ActiveRunStatus;
  pauses: PauseInterval[];
};

/** What is saved when a run ends. Stage 4 moves this into the database. */
export type FinishedRunMeta = Run & { pauses: PauseInterval[] };
