import { randomUUID } from "expo-crypto";
import * as Location from "expo-location";

import { getReadyDb } from "@/db/ready";
import {
  deleteRun,
  finishRun,
  insertRun,
  lastPointTime,
  loadRun,
  loadUnfinishedRun,
  saveActiveRun,
  UnfinishedRunExistsError,
} from "@/db/runRepo";
import type { ActiveRun, FinishedRunMeta } from "@/lib/types";
import { LOCATION_TASK } from "@/recording/locationTask";
import { beginRun, interruptRun, pauseRun, resumeRun } from "@/recording/runMachine";

export type Problem = {
  kind: "services_off" | "foreground_denied" | "background_denied" | "start_failed";
  message: string;
  canAskAgain: boolean;
};

export type StartResult = { ok: true; run: ActiveRun } | { ok: false; problem: Problem };

function startFailed(message: string): Problem {
  return { kind: "start_failed", message, canAskAgain: false };
}

/** Everything that must be true before recording can start. Returns the first problem found. */
async function checkReady(): Promise<Problem | null> {
  if (!(await Location.hasServicesEnabledAsync())) {
    return {
      kind: "services_off",
      message: "Location is switched off. Turn it on in your phone's settings.",
      canAskAgain: false,
    };
  }

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) {
    return {
      kind: "foreground_denied",
      message: "StrideLab needs location access to record a run.",
      canAskAgain: foreground.canAskAgain,
    };
  }

  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) {
    return {
      kind: "background_denied",
      message: 'To keep recording with the screen off, set location access to "Allow all the time".',
      canAskAgain: background.canAskAgain,
    };
  }

  return null;
}

async function startUpdates(): Promise<void> {
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 5000,
    distanceInterval: 0,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "StrideLab is recording",
      notificationBody: "Tracking your run.",
    },
  });
}

async function stopUpdates(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** The order matters: the saved state is written BEFORE the phone is told to start or stop. */
export async function startRecording(): Promise<StartResult> {
  const db = await getReadyDb();
  if (await loadUnfinishedRun(db)) {
    return { ok: false, problem: startFailed("Finish or discard the current run first.") };
  }

  const problem = await checkReady();
  if (problem) return { ok: false, problem };

  const run = beginRun(randomUUID(), Date.now());
  try {
    await insertRun(db, run); // first, so the background task sees "recording"
  } catch (error) {
    if (error instanceof UnfinishedRunExistsError) {
      return { ok: false, problem: startFailed(error.message) };
    }
    throw error;
  }

  try {
    await startUpdates();
  } catch (error) {
    await deleteRun(db, run.id);
    return { ok: false, problem: startFailed(`Could not start recording: ${String(error)}`) };
  }
  return { ok: true, run };
}

export async function pauseRecording(run: ActiveRun): Promise<ActiveRun> {
  const db = await getReadyDb();
  const paused = pauseRun(run, Date.now());
  await saveActiveRun(db, paused); // first, so any late points are ignored
  await stopUpdates();
  return paused;
}

export async function resumeRecording(run: ActiveRun): Promise<StartResult> {
  const problem = await checkReady(); // permissions may have changed while paused
  if (problem) return { ok: false, problem };

  const db = await getReadyDb();
  const resumed = resumeRun(run, Date.now());
  await saveActiveRun(db, resumed);

  try {
    await startUpdates();
  } catch (error) {
    await saveActiveRun(db, run); // back to paused
    return { ok: false, problem: startFailed(`Could not resume recording: ${String(error)}`) };
  }
  return { ok: true, run: resumed };
}

async function finish(runId: string, endedAt: number, recovered: boolean): Promise<FinishedRunMeta> {
  const db = await getReadyDb();
  await finishRun(db, runId, endedAt, recovered); // one transaction: pauses closed, run finished
  const finished = await loadRun(db, runId);
  if (!finished) throw new Error("The finished run could not be read back.");
  return finished;
}

export async function stopRecording(run: ActiveRun): Promise<FinishedRunMeta> {
  await stopUpdates();
  return finish(run.id, Date.now(), false);
}

/** The user chose to keep an interrupted run. It ends at the last point that was saved. */
export async function recoverRun(run: ActiveRun): Promise<FinishedRunMeta> {
  const db = await getReadyDb();
  const last = await lastPointTime(db, run.id);
  return finish(run.id, last ?? run.startedAt, true);
}

export async function discardRun(run: ActiveRun): Promise<void> {
  await stopUpdates();
  await deleteRun(await getReadyDb(), run.id);
}

/**
 * Called when the app opens or comes back to the front. If the database says
 * "recording" but nothing is recording any more, the run was interrupted, and the user
 * decides what happens to it. It never becomes a finished run silently.
 */
export async function loadActiveRun(): Promise<ActiveRun | null> {
  const db = await getReadyDb();
  const run = await loadUnfinishedRun(db);
  if (!run) return null;

  if (run.status === "recording") {
    const stillRecording = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
    if (!stillRecording) {
      const interrupted = interruptRun(run);
      await saveActiveRun(db, interrupted);
      return interrupted;
    }
  }
  return run;
}
