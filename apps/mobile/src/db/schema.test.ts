import { migrate, SCHEMA_VERSION } from "@/db/schema";
import { createTestDb, sqliteIsAvailable } from "@/db/testDb";

const describeWithSqlite = sqliteIsAvailable() ? describe : describe.skip;

describeWithSqlite("database schema", () => {
  it("a new database is migrated to the current version", async () => {
    const db = createTestDb();

    await migrate(db);

    const row = await db.first<{ user_version: number }>("PRAGMA user_version");
    expect(row?.user_version).toBe(SCHEMA_VERSION);
  });

  it("migrating twice changes nothing and does not fail", async () => {
    const db = createTestDb();
    await migrate(db);

    await expect(migrate(db)).resolves.toBeUndefined();
  });

  it("creates the three tables", async () => {
    const db = createTestDb();
    await migrate(db);

    const tables = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    );

    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(["pauses", "points", "runs"]));
  });

  it("refuses a second unfinished run", async () => {
    const db = createTestDb();
    await migrate(db);
    await db.run("INSERT INTO runs (id, started_at, status) VALUES ('a', 1, 'recording')");

    await expect(db.run("INSERT INTO runs (id, started_at, status) VALUES ('b', 2, 'paused')")).rejects.toThrow(
      /UNIQUE/
    );
  });

  it("allows any number of finished runs next to one unfinished run", async () => {
    const db = createTestDb();
    await migrate(db);
    await db.run("INSERT INTO runs (id, started_at, ended_at, status) VALUES ('a', 1, 2, 'finished')");
    await db.run("INSERT INTO runs (id, started_at, ended_at, status) VALUES ('b', 3, 4, 'finished')");

    await expect(db.run("INSERT INTO runs (id, started_at, status) VALUES ('c', 5, 'recording')")).resolves.toEqual({
      changes: 1,
    });
  });

  it("rejects a status that does not exist", async () => {
    const db = createTestDb();
    await migrate(db);

    await expect(db.run("INSERT INTO runs (id, started_at, status) VALUES ('a', 1, 'flying')")).rejects.toThrow(
      /CHECK/
    );
  });

  it("refuses two readings with the same run and time", async () => {
    const db = createTestDb();
    await migrate(db);
    await db.run("INSERT INTO runs (id, started_at, status) VALUES ('a', 1, 'recording')");
    await db.run("INSERT INTO points (run_id, t, lat, lon) VALUES ('a', 10, 1, 2)");

    await expect(db.run("INSERT INTO points (run_id, t, lat, lon) VALUES ('a', 10, 3, 4)")).rejects.toThrow(
      /UNIQUE/
    );
  });

  it("a failed transaction leaves nothing behind", async () => {
    const db = createTestDb();
    await migrate(db);

    await expect(
      db.transaction(async (tx) => {
        await tx.run("INSERT INTO runs (id, started_at, status) VALUES ('a', 1, 'recording')");
        throw new Error("something went wrong halfway");
      })
    ).rejects.toThrow("halfway");

    const row = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM runs");
    expect(row?.n).toBe(0);
  });
});
