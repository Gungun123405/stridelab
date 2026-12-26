import type { ActiveRun } from "@/lib/types";
import {
  activeDurationMs,
  beginRun,
  closeOpenPause,
  finishedDurationMs,
  interruptRun,
  pauseRun,
  resumeRun,
} from "@/recording/runMachine";

const START = 1_800_000_000_000;

describe("run state machine", () => {
  it("a new run is recording with no pauses", () => {
    const run = beginRun("abc", START);

    expect(run).toEqual({ id: "abc", startedAt: START, status: "recording", pauses: [] });
  });

  it("pausing records the start of a pause", () => {
    const run = pauseRun(beginRun("abc", START), START + 10_000);

    expect(run.status).toBe("paused");
    expect(run.pauses).toEqual([{ start: START + 10_000, end: null }]);
  });

  it("resuming closes the open pause", () => {
    const paused = pauseRun(beginRun("abc", START), START + 10_000);

    const run = resumeRun(paused, START + 40_000);

    expect(run.status).toBe("recording");
    expect(run.pauses).toEqual([{ start: START + 10_000, end: START + 40_000 }]);
  });

  it("cannot pause a run that is already paused", () => {
    const paused = pauseRun(beginRun("abc", START), START + 10_000);

    expect(() => pauseRun(paused, START + 20_000)).toThrow("cannot pause");
  });

  it("cannot resume a run that is recording", () => {
    expect(() => resumeRun(beginRun("abc", START), START + 5_000)).toThrow("cannot resume");
  });

  it("a recording run that is found dead becomes interrupted", () => {
    const run = interruptRun(beginRun("abc", START));

    expect(run.status).toBe("interrupted");
  });

  it("a paused run is not interrupted by a kill", () => {
    const paused = pauseRun(beginRun("abc", START), START + 10_000);

    expect(interruptRun(paused)).toEqual(paused);
  });

  it("does not modify the run it was given", () => {
    const original = beginRun("abc", START);
    const copy: ActiveRun = JSON.parse(JSON.stringify(original));

    pauseRun(original, START + 1_000);

    expect(original).toEqual(copy);
  });

  it("the clock excludes pauses", () => {
    // 100 s since the start, with a 30 s pause: 70 s on the clock
    const run: ActiveRun = {
      id: "abc",
      startedAt: START,
      status: "recording",
      pauses: [{ start: START + 20_000, end: START + 50_000 }],
    };

    expect(activeDurationMs(run, START + 100_000)).toBe(70_000);
  });

  it("an open pause counts until now", () => {
    const paused = pauseRun(beginRun("abc", START), START + 60_000);

    // 60 s of running, then paused: the clock stays at 60 s however long we wait
    expect(activeDurationMs(paused, START + 90_000)).toBe(60_000);
    expect(activeDurationMs(paused, START + 500_000)).toBe(60_000);
  });

  it("closing a pause leaves closed pauses alone", () => {
    const pauses = [
      { start: 1, end: 2 },
      { start: 5, end: null },
    ];

    expect(closeOpenPause(pauses, 9)).toEqual([
      { start: 1, end: 2 },
      { start: 5, end: 9 },
    ]);
  });

  it("a finished run's duration excludes its pauses", () => {
    const pauses = [{ start: START + 20_000, end: START + 50_000 }];

    expect(finishedDurationMs(START, START + 100_000, pauses)).toBe(70_000);
  });
});
