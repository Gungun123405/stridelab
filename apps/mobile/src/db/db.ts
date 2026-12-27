// The small slice of a SQL database that the app needs. The real implementation wraps
// expo-sqlite (database.ts); the tests use a different SQLite behind the same shape.

export type SqlValue = string | number | null;

export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /**
   * Everything inside `work` succeeds together or is undone together.
   * `work` receives a Db bound to the transaction and must use that one.
   */
  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T>;
}
