import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { getReadyDb } from "@/db/ready";
import { loadPoints } from "@/db/runRepo";
import type { ActiveRun, FinishedRunMeta } from "@/lib/types";
import {
  discardRun,
  loadActiveRun,
  pauseRecording,
  recoverRun,
  resumeRecording,
  startRecording,
  stopRecording,
  type Problem,
} from "@/recording/recorder";
import { activeDurationMs } from "@/recording/runMachine";
import { describeSignal, type Signal } from "@/recording/signal";
import { computeStats, type RunStats } from "@/recording/stats";

/**
 * The Record screen's view of the recorder. The truth lives on disk; this hook reads it
 * once a second and hands the screen ready-to-show numbers.
 */
export function useRecorder() {
  const [active, setActive] = useState<ActiveRun | null>(null);
  const [stats, setStats] = useState<RunStats | null>(null);
  const [signal, setSignal] = useState<Signal>("searching");
  const [clockMs, setClockMs] = useState(0);
  const [hasPoints, setHasPoints] = useState(false);
  const [locationOff, setLocationOff] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastFinished, setLastFinished] = useState<FinishedRunMeta | null>(null);

  // When the app opens, and every time it comes back to the front, ask what state the run is in.
  useEffect(() => {
    const reload = () => {
      loadActiveRun().then(setActive).catch((error) => {
        setProblem({ kind: "start_failed", message: String(error), canAskAgain: false });
      });
    };
    reload();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, []);

  // While there is a run, refresh the numbers once a second.
  useEffect(() => {
    if (!active) {
      setStats(null);
      setClockMs(0);
      setHasPoints(false);
      setLocationOff(false);
      return;
    }

    let cancelled = false;
    let ticking = false;
    let ticks = 0;

    const tick = async () => {
      if (ticking) return; // never let two refreshes overlap
      ticking = true;
      try {
        const now = Date.now();
        const points = await loadPoints(await getReadyDb(), active.id);
        if (cancelled) return;

        setClockMs(activeDurationMs(active, now));
        setStats(computeStats(points, active.pauses, now));
        setSignal(describeSignal(points, now));
        setHasPoints(points.length > 0);

        ticks += 1;
        if (active.status === "recording" && ticks % 5 === 0) {
          const enabled = await Location.hasServicesEnabledAsync();
          if (!cancelled) setLocationOff(!enabled);
        }
      } catch (error) {
        console.warn("Could not refresh the run:", error);
      } finally {
        ticking = false;
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [active]);

  const guarded = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setProblem({ kind: "start_failed", message: String(error), canAskAgain: false });
    } finally {
      setBusy(false);
    }
  }, []);

  const start = () =>
    guarded(async () => {
      setProblem(null);
      const result = await startRecording();
      if (result.ok) {
        setActive(result.run);
        setLastFinished(null);
      } else {
        setProblem(result.problem);
      }
    });

  const pause = () =>
    guarded(async () => {
      if (active) setActive(await pauseRecording(active));
    });

  const resume = () =>
    guarded(async () => {
      if (!active) return;
      setProblem(null);
      const result = await resumeRecording(active);
      if (result.ok) setActive(result.run);
      else setProblem(result.problem);
    });

  const stop = () =>
    guarded(async () => {
      if (!active) return;
      const meta = await stopRecording(active);
      setActive(null);
      setLastFinished(meta);
    });

  const recover = () =>
    guarded(async () => {
      if (!active) return;
      const meta = await recoverRun(active);
      setActive(null);
      setLastFinished(meta);
    });

  const discard = () =>
    guarded(async () => {
      if (!active) return;
      await discardRun(active);
      setActive(null);
    });

  return {
    active,
    stats,
    signal,
    clockMs,
    hasPoints,
    locationOff,
    problem,
    busy,
    lastFinished,
    dismissProblem: () => setProblem(null),
    start,
    pause,
    resume,
    stop,
    recover,
    discard,
  };
}
