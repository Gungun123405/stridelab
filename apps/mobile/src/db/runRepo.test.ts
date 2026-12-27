import type { Db } from "@/db/db";
import {
  countPoints,
  deleteRun,
  finishRun,
  importRun,
  insertRun,
  lastPointTime,
  listFinishedRuns,
  loadPoints,
  loadRun,
  loadUnfinishedRun,
  recordPoints,
  saveActiveRun,
  UnfinishedRunExistsError,
} from "@/db/runRepo";
import { migrate } from "@/db/schema";
import { createTestDb, sqliteIsAvailable } from "@/db/testDb";
import type { Point } from "@/lib/types";
import { beginRun, pauseRun, resumeRun } from "@/recording/runMachine";

const START = 1_800_000_000_000;

function point(seconds: number, accuracy: number | null = 5): Point {
  return { timestamp: START + seconds * 1000, latitude: 28.19, longitude: 76.63, accuracy, speed: 1.2 };
}

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await migrate(db);
  return db;
}

const describeWithSqlite = sqliteIsAvailable() ? describe : describe.skip;

describeWithSqlite("the run that is being recorded", () => {
  it("a new run is found as the unfinished run", async () => {
    const db = await freshDb();

    await insertRun(db, beginRun("run-1", START));

    expect(await loadUnfinishedRun(db)).toEqual({
      id: "run-1",
      startedAt: START,
      status: "recording",
      pauses: [],
    });
  });

  it("there is no unfinished run in an empty database", async () => {
    expect(await loadUnfinishedRun(await freshDb())).toBeNull();
  });

  it("a second unfinished run is refused with a clear error", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    await expect(insertRun(db, beginRun("run-2", START + 1000))).rejects.toBeInstanceOf(UnfinishedRunExistsError);
  });

  it("pausing and resuming are saved with their pauses", async () => {
    const db = await freshDb();
    const run = beginRun("run-1", START);
    await insertRun(db, run);

    const paused = pauseRun(run, START + 10_000);
    await saveActiveRun(db, paused);
    expect(await loadUnfinishedRun(db)).toEqual(paused);

    const resumed = resumeRun(paused, START + 40_000);
    await saveActiveRun(db, resumed);
    expect(await loadUnfinishedRun(db)).toEqual(resumed);
    expect(resumed.pauses).toEqual([{ start: START + 10_000, end: START + 40_000 }]);
  });

  it("saving a run that does not exist is an error", async () => {
    const db = await freshDb();

    await expect(saveActiveRun(db, beginRun("ghost", START))).rejects.toThrow("no longer exists");
  });
});

describeWithSqlite("points", () => {
  it("readings are stored for the run that is recording, in time order", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    const stored = await recordPoints(db, [point(10), point(0), point(5)]);

    expect(stored).toBe(3);
    const points = await loadPoints(db, "run-1");
    expect(points.map((p) => p.timestamp)).toEqual([START, START + 5000, START + 10_000]);
    expect(points[0]).toEqual(point(0));
  });

  it("the same batch delivered twice does not create duplicates", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    await recordPoints(db, [point(0), point(5)]);
    const secondTime = await recordPoints(db, [point(0), point(5)]);

    expect(secondTime).toBe(0);
    expect(await countPoints(db, "run-1")).toBe(2);
  });

  it("nothing is stored while the run is paused", async () => {
    const db = await freshDb();
    const run = beginRun("run-1", START);
    await insertRun(db, run);
    await saveActiveRun(db, pauseRun(run, START + 1000));

    const stored = await recordPoints(db, [point(5)]);

    expect(stored).toBe(0);
    expect(await countPoints(db, "run-1")).toBe(0);
  });

  it("nothing is stored when no run exists", async () => {
    expect(await recordPoints(await freshDb(), [point(0)])).toBe(0);
  });

  it("an empty batch stores nothing", async () => {
    expect(await recordPoints(await freshDb(), [])).toBe(0);
  });

  it("missing accuracy and speed are kept as null", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    await recordPoints(db, [{ timestamp: START, latitude: 1, longitude: 2 }]);

    const [stored] = await loadPoints(db, "run-1");
    expect(stored.accuracy).toBeNull();
    expect(stored.speed).toBeNull();
  });

  it("the last point time is the newest reading", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));
    await recordPoints(db, [point(0), point(30), point(10)]);

    expect(await lastPointTime(db, "run-1")).toBe(START + 30_000);
  });

  it("a run without points has no last point time", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    expect(await lastPointTime(db, "run-1")).toBeNull();
  });
});

describeWithSqlite("finishing and listing runs", () => {
  it("a finished run keeps its points and is listed", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));
    await recordPoints(db, [point(0), point(5)]);

    await finishRun(db, "run-1", START + 60_000, false);

    expect(await loadUnfinishedRun(db)).toBeNull();
    expect(await loadRun(db, "run-1")).toEqual({
      id: "run-1",
      startedAt: START,
      endedAt: START + 60_000,
      status: "finished",
      syncStatus: "pending",
      pauses: [],
    });
    expect(await countPoints(db, "run-1")).toBe(2);
  });

  it("finishing while paused closes the open pause at the end time", async () => {
    const db = await freshDb();
    const run = beginRun("run-1", START);
    await insertRun(db, run);
    await saveActiveRun(db, pauseRun(run, START + 10_000));

    await finishRun(db, "run-1", START + 50_000, false);

    const finished = await loadRun(db, "run-1");
    expect(finished?.pauses).toEqual([{ start: START + 10_000, end: START + 50_000 }]);
  });

  it("a recovered run is marked as recovered", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    await finishRun(db, "run-1", START + 5000, true);

    expect((await loadRun(db, "run-1"))?.recovered).toBe(true);
  });

  it("a finished run cannot be finished again or changed back", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));
    await finishRun(db, "run-1", START + 5000, false);

    await expect(finishRun(db, "run-1", START + 9000, false)).rejects.toThrow("already finished");
    await expect(saveActiveRun(db, beginRun("run-1", START))).rejects.toThrow("already finished");
  });

  it("after finishing, a new run can start", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));
    await finishRun(db, "run-1", START + 5000, false);

    await expect(insertRun(db, beginRun("run-2", START + 10_000))).resolves.toBeUndefined();
  });

  it("runs are listed newest first, with their pauses", async () => {
    const db = await freshDb();
    for (const [id, offset] of [["old", 0], ["new", 100_000]] as const) {
      const run = beginRun(id, START + offset);
      await insertRun(db, run);
      await saveActiveRun(db, pauseRun(run, START + offset + 1000));
      await finishRun(db, id, START + offset + 9000, false);
    }

    const runs = await listFinishedRuns(db);

    expect(runs.map((r) => r.id)).toEqual(["new", "old"]);
    expect(runs[0].pauses).toEqual([{ start: START + 101_000, end: START + 109_000 }]);
  });

  it("an unfinished run is not in the finished list", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("run-1", START));

    expect(await listFinishedRuns(db)).toEqual([]);
    expect(await loadRun(db, "run-1")).toBeNull();
  });
});

describeWithSqlite("deleting a run", () => {
  it("removes the run with its pauses and points, and leaves other runs alone", async () => {
    const db = await freshDb();
    const keep = beginRun("keep", START);
    await insertRun(db, keep);
    await recordPoints(db, [point(0)]);
    await finishRun(db, "keep", START + 5000, false);

    const doomed = beginRun("doomed", START + 10_000);
    await insertRun(db, doomed);
    await saveActiveRun(db, pauseRun(doomed, START + 11_000));
    await saveActiveRun(db, resumeRun(pauseRun(doomed, START + 11_000), START + 12_000));
    await recordPoints(db, [point(20), point(25)]);

    await deleteRun(db, "doomed");

    expect(await loadUnfinishedRun(db)).toBeNull();
    expect(await countPoints(db, "doomed")).toBe(0);
    const pauses = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM pauses WHERE run_id = 'doomed'");
    expect(pauses?.n).toBe(0);
    expect(await countPoints(db, "keep")).toBe(1);
  });
});

describeWithSqlite("importing runs from the earlier file-based version", () => {
  const finished = {
    id: "old-1",
    startedAt: START,
    endedAt: START + 60_000,
    status: "finished" as const,
    syncStatus: "pending" as const,
    recovered: false,
    pauses: [{ start: START + 10_000, end: START + 20_000 }],
  };

  it("imports a finished run with its pauses and points", async () => {
    const db = await freshDb();

    const outcome = await importRun(db, finished, [point(0), point(5)]);

    expect(outcome).toBe("imported");
    expect((await loadRun(db, "old-1"))?.pauses).toEqual(finished.pauses);
    expect(await countPoints(db, "old-1")).toBe(2);
  });

  it("importing the same run again changes nothing", async () => {
    const db = await freshDb();
    await importRun(db, finished, [point(0)]);

    const outcome = await importRun(db, finished, [point(0), point(5)]);

    expect(outcome).toBe("exists");
    expect(await countPoints(db, "old-1")).toBe(1);
  });

  it("an unfinished run is imported when nothing else is unfinished", async () => {
    const db = await freshDb();

    const outcome = await importRun(
      db,
      { ...finished, id: "old-2", endedAt: null, status: "interrupted", pauses: [] },
      [point(0)]
    );

    expect(outcome).toBe("imported");
    expect((await loadUnfinishedRun(db))?.id).toBe("old-2");
  });

  it("an unfinished run is blocked, and nothing is imported, when another is already unfinished", async () => {
    const db = await freshDb();
    await insertRun(db, beginRun("current", START));

    const outcome = await importRun(
      db,
      { ...finished, id: "old-2", endedAt: null, status: "interrupted", pauses: [] },
      [point(0)]
    );

    expect(outcome).toBe("blocked");
    expect(await countPoints(db, "old-2")).toBe(0);
  });
});
