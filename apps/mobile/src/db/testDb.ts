import type { Db, SqlValue } from "@/db/db";

// A real SQLite behind the same Db shape, so the SQL can be tested without a phone.
// It uses the SQLite built into recent Node versions (node:sqlite, Node 22.13 or newer).

type NodeStatement = {
  run(...params: SqlValue[]): { changes: number | bigint };
  all(...params: SqlValue[]): unknown[];
  get(...params: SqlValue[]): unknown;
};
type NodeDatabase = { exec(sql: string): void; prepare(sql: string): NodeStatement };

export function sqliteIsAvailable(): boolean {
  try {
    jest.requireActual("node:sqlite");
    return true;
  } catch {
    return false;
  }
}

export function createTestDb(): Db {
  const { DatabaseSync } = jest.requireActual("node:sqlite") as {
    DatabaseSync: new (path: string) => NodeDatabase;
  };
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");

  const db: Db = {
    exec: async (sql) => raw.exec(sql),
    run: async (sql, params = []) => ({ changes: Number(raw.prepare(sql).run(...params).changes) }),
    all: async <T>(sql: string, params: SqlValue[] = []) => raw.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[] = []) => (raw.prepare(sql).get(...params) as T) ?? null,
    transaction: async <T>(work: (tx: Db) => Promise<T>): Promise<T> => {
      raw.exec("BEGIN");
      try {
        const result = await work(db);
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return db;
}
