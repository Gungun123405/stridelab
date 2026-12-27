import * as SQLite from "expo-sqlite";

import type { Db } from "@/db/db";
import { retryWhenBusy } from "@/db/retry";
import { migrate } from "@/db/schema";

type Connection = Pick<SQLite.SQLiteDatabase, "execAsync" | "runAsync" | "getAllAsync" | "getFirstAsync">;

function wrap(raw: SQLite.SQLiteDatabase, connection: Connection, insideTransaction: boolean): Db {
  const db: Db = {
    exec: (sql) => retryWhenBusy(() => connection.execAsync(sql)),
    run: (sql, params = []) =>
      retryWhenBusy(async () => {
        const result = await connection.runAsync(sql, params);
        return { changes: result.changes };
      }),
    all: <T>(sql: string, params: (string | number | null)[] = []) =>
      retryWhenBusy(() => connection.getAllAsync<T>(sql, params)),
    first: <T>(sql: string, params: (string | number | null)[] = []) =>
      retryWhenBusy(() => connection.getFirstAsync<T>(sql, params)),
    transaction: <T>(work: (tx: Db) => Promise<T>): Promise<T> => {
      // Already inside a transaction: simply join it.
      if (insideTransaction) return work(db);

      return retryWhenBusy(async () => {
        let result: T | undefined;
        // An exclusive transaction runs on its own connection, so reads and writes from
        // other parts of the app cannot slip into the middle of it.
        await raw.withExclusiveTransactionAsync(async (txn) => {
          result = await work(wrap(raw, txn, true));
        });
        return result as T;
      });
    },
  };
  return db;
}

let opening: Promise<Db> | null = null;

/** One connection per JavaScript context, opened and migrated on first use. */
export function getDb(): Promise<Db> {
  if (!opening) {
    opening = (async () => {
      const raw = await SQLite.openDatabaseAsync("stridelab.db");
      // WAL lets readers and a writer work at the same time; busy_timeout makes a
      // blocked connection wait a moment instead of failing at once.
      await raw.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
      const db = wrap(raw, raw, false);
      await migrate(db);
      return db;
    })().catch((error) => {
      opening = null; // allow a retry on the next call
      throw error;
    });
  }
  return opening;
}
