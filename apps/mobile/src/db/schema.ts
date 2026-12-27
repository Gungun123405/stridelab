import type { Db } from "@/db/db";

// Each migration moves the database from version N-1 to N. The version number lives
// inside the database file (PRAGMA user_version), so the app always knows where it is.
// Never edit an old migration: add a new one.
const MIGRATIONS: Record<number, string> = {
  1: `
    CREATE TABLE runs (
      id          TEXT PRIMARY KEY NOT NULL,
      started_at  INTEGER NOT NULL,           -- Unix milliseconds, UTC
      ended_at    INTEGER,                    -- null until the run is finished
      status      TEXT NOT NULL CHECK (status IN ('recording', 'paused', 'interrupted', 'finished')),
      sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'uploading', 'synced', 'failed')),
      recovered   INTEGER NOT NULL DEFAULT 0 CHECK (recovered IN (0, 1))
    );

    -- The database itself guarantees at most ONE unfinished run at any time.
    CREATE UNIQUE INDEX one_unfinished_run ON runs ((1)) WHERE status <> 'finished';

    CREATE TABLE pauses (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id   TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
      start_at INTEGER NOT NULL,
      end_at   INTEGER                        -- null while the pause is going on
    );
    CREATE INDEX pauses_by_run ON pauses (run_id);

    -- One reading per (run, time): a batch delivered twice cannot create duplicates.
    CREATE TABLE points (
      run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
      t      INTEGER NOT NULL,                -- Unix milliseconds, UTC
      lat    REAL NOT NULL,
      lon    REAL NOT NULL,
      acc    REAL,
      speed  REAL,
      PRIMARY KEY (run_id, t)
    ) WITHOUT ROWID;
  `,
};

export const SCHEMA_VERSION = Math.max(...Object.keys(MIGRATIONS).map(Number));

export async function migrate(db: Db): Promise<void> {
  let version = (await db.first<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;

  while (version < SCHEMA_VERSION) {
    const next = version + 1;
    await db.transaction(async (tx) => {
      // Another part of the app may have migrated while we waited: check again inside.
      const current = (await tx.first<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
      if (current >= next) return;
      await tx.exec(MIGRATIONS[next]);
      await tx.exec(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
