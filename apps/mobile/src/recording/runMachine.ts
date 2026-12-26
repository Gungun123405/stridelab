import type { ActiveRun, PauseInterval } from "@/lib/types";

// The rules of a run's life: recording <-> paused, and "interrupted" when the app was
// killed mid-run. These functions only compute the next state; they never touch the disk.

export function beginRun(id: string, now: number): ActiveRun {
  return { id, startedAt: now, status: "recording", pauses: [] };
}

export function pauseRun(run: ActiveRun, now: number): ActiveRun {
  if (run.status !== "recording") {
    throw new Error(`cannot pause a run that is ${run.status}`);
  }
  return { ...run, status: "paused", pauses: [...run.pauses, { start: now, end: null }] };
}

export function resumeRun(run: ActiveRun, now: number): ActiveRun {
  if (run.status !== "paused") {
    throw new Error(`cannot resume a run that is ${run.status}`);
  }
  return { ...run, status: "recording", pauses: closeOpenPause(run.pauses, now) };
}

/** A run that was recording when the app died. A paused run is not interrupted: nothing was lost. */
export function interruptRun(run: ActiveRun): ActiveRun {
  return run.status === "recording" ? { ...run, status: "interrupted" } : run;
}

export function closeOpenPause(pauses: PauseInterval[], at: number): PauseInterval[] {
  return pauses.map((pause) => (pause.end === null ? { ...pause, end: at } : pause));
}

export function pausedMs(pauses: PauseInterval[], now: number): number {
  return pauses.reduce((total, pause) => total + Math.max(0, (pause.end ?? now) - pause.start), 0);
}

/** Time on the clock: everything since the start, minus the pauses. */
export function activeDurationMs(run: ActiveRun, now: number): number {
  return Math.max(0, now - run.startedAt - pausedMs(run.pauses, now));
}

export function finishedDurationMs(startedAt: number, endedAt: number, pauses: PauseInterval[]): number {
  return Math.max(0, endedAt - startedAt - pausedMs(pauses, endedAt));
}
