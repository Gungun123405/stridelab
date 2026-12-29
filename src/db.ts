import { readFileSync } from "node:fs";

import mysql from "mysql2/promise";
import type { RowDataPacket } from "mysql2/promise";

export type Pool = mysql.Pool;
export type Connection = mysql.PoolConnection;
/** Either the pool or one connection that is inside a transaction. */
export type Queryable = Pick<Pool, "execute" | "query">;

export type SslMode = "off" | "on" | "skip-verify";

export type DbConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: SslMode;
  sslCaFile?: string;
};

/**
 * MySQL 8 logs users in with caching_sha2_password. The first login of an account must
 * send the password over an encrypted connection, so TLS is needed.
 */
export function sslOptions(mode: SslMode = "off", caFile?: string): mysql.SslOptions | undefined {
  if (mode === "off") return undefined;
  if (mode === "skip-verify") return { rejectUnauthorized: false };
  return caFile ? { ca: readFileSync(caFile, "utf8") } : {};
}

export function createPool(config: DbConfig): Pool {
  const { ssl, sslCaFile, ...connection } = config;
  return mysql.createPool({
    ...connection,
    ssl: sslOptions(ssl, sslCaFile),
    charset: "utf8mb4",
    waitForConnections: true,
    connectionLimit: 10,
    // Timestamps are Unix milliseconds in BIGINT columns: return them as numbers, not strings.
    supportBigNumbers: true,
    bigNumberStrings: false,
    timezone: "Z",
  });
}

/** Everything inside `work` succeeds together or is undone together. */
export async function withTransaction<T>(pool: Pool, work: (connection: Connection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function rows<T>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await db.execute<RowDataPacket[]>(sql, params as never[]);
  return result as unknown as T[];
}

export async function firstRow<T>(db: Queryable, sql: string, params: unknown[] = []): Promise<T | null> {
  return (await rows<T>(db, sql, params))[0] ?? null;
}

/** Runs an INSERT, UPDATE or DELETE and returns how many rows it changed. */
export async function execute(db: Queryable, sql: string, params: unknown[] = []): Promise<number> {
  const [result] = await db.execute(sql, params as never[]);
  return (result as { affectedRows: number }).affectedRows;
}

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "ER_DUP_ENTRY";
}

/** MySQL returns JSON columns already parsed; MariaDB returns them as text. Accept both. */
export function parseJson<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}
