import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import request from "supertest";

import type { AnalyticsClient } from "../src/analytics";
import { AnalyticsRejectedError, AnalyticsUnavailableError } from "../src/analytics";
import { createApp } from "../src/app";
import type { Config } from "../src/config";
import { createPool, sslOptions } from "../src/db";
import type { SslMode } from "../src/db";
import type { Pool } from "../src/db";
import { migrate } from "../src/migrate";
import { createPasswordHasher } from "../src/passwords";
import type { PointBody } from "../src/validation";

export const TEST_SECRET = "a-test-secret-that-is-at-least-32-characters-long";

const adminSsl = (): SslMode => (process.env.TEST_DB_SSL ?? "off") as SslMode;

const admin = () => ({
  host: process.env.TEST_DB_HOST ?? "127.0.0.1",
  port: Number(process.env.TEST_DB_PORT ?? 3306),
  user: process.env.TEST_DB_USER ?? "root",
  password: process.env.TEST_DB_PASSWORD ?? "",
});

export type TestDatabase = { pool: Pool; name: string; drop(): Promise<void> };

/** A brand-new, empty database just for one test file. It is deleted afterwards. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `stridelab_test_${randomBytes(6).toString("hex")}`;

  let connection: mysql.Connection;
  try {
    connection = await mysql.createConnection({ ...admin(), ssl: sslOptions(adminSsl()) });
  } catch (error) {
    throw new Error(
      "Cannot reach MySQL for the integration tests. Start MySQL and set TEST_DB_HOST, TEST_DB_PORT, " +
        "TEST_DB_USER and TEST_DB_PASSWORD (the user needs permission to create databases). " +
        `On MySQL 8 you probably also need TEST_DB_SSL=skip-verify. Cause: ${String(error)}`
    );
  }
  await connection.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4`);
  await connection.end();

  const pool = createPool({ ...admin(), ssl: adminSsl(), database: name });
  await migrate(pool);

  return {
    pool,
    name,
    async drop() {
      await pool.end();
      const cleanup = await mysql.createConnection({ ...admin(), ssl: sslOptions(adminSsl()) });
      await cleanup.query(`DROP DATABASE \`${name}\``);
      await cleanup.end();
    },
  };
}

export function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 0,
    db: { host: "", port: 0, user: "", password: "", database: "", ssl: "off" },
    jwtAccessSecret: TEST_SECRET,
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    analyticsUrl: "http://analytics.invalid",
    analyticsTimeoutMs: 1000,
    authRateLimitMax: 1000,
    ...overrides,
  };
}

export type FakeAnalytics = AnalyticsClient & {
  calls: PointBody[][];
  mode: "ok" | "unavailable" | "rejected";
};

export const FAKE_RESULT = { summary: { total_distance_m: 123.4, elapsed_s: 60 }, splits: [] };

/** Stands in for the Python service. It records how it was called. */
export function fakeAnalytics(mode: FakeAnalytics["mode"] = "ok"): FakeAnalytics {
  const fake: FakeAnalytics = {
    calls: [],
    mode,
    async analyze(points) {
      fake.calls.push(points);
      if (fake.mode === "unavailable") throw new AnalyticsUnavailableError("down");
      if (fake.mode === "rejected") throw new AnalyticsRejectedError("no usable points after cleaning");
      return FAKE_RESULT;
    },
  };
  return fake;
}

export function makeApp(db: TestDatabase, analytics: AnalyticsClient, config: Partial<Config> = {}) {
  return createApp({
    pool: db.pool,
    config: makeConfig(config),
    analytics,
    // A small scrypt cost keeps the tests fast. Real hashes use a much higher one.
    passwords: createPasswordHasher(2 ** 10),
  });
}

export type TestApp = ReturnType<typeof makeApp>;

export type Session = { accessToken: string; refreshToken: string; userId: number; email: string };

export async function registerUser(app: TestApp, email: string, password = "correct horse battery"): Promise<Session> {
  const response = await request(app).post("/auth/register").send({ email, password });
  if (response.status !== 201) throw new Error(`register failed: ${response.status} ${JSON.stringify(response.body)}`);
  return {
    accessToken: response.body.accessToken,
    refreshToken: response.body.refreshToken,
    userId: response.body.user.id,
    email: response.body.user.email,
  };
}

export const bearer = (session: Session) => `Bearer ${session.accessToken}`;

// 2026-12-24 02:09:29 UTC
export const T0 = 1_798_078_169_000;

export function makePoints(count: number, intervalMs = 5000) {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: T0 + i * intervalMs,
    latitude: 28.19 + i * 0.00003,
    longitude: 76.63,
    accuracy: 6.5,
    speed: 1.2,
  }));
}

export function makeRunBody(pointCount = 5) {
  return {
    startedAt: T0,
    endedAt: T0 + pointCount * 5000,
    pauses: [] as { start: number; end: number }[],
    points: makePoints(pointCount),
  };
}

export const RUN_ID = "3f2b8c1e-5d4a-4e7b-9c1d-0a1b2c3d4e5f";
