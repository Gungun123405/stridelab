import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rows } from "../../src/db";
import { currentVersion, migrate } from "../../src/migrate";
import { MIGRATIONS } from "../../src/migrations";
import { createTestDatabase } from "../helpers";
import type { TestDatabase } from "../helpers";

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(async () => {
  await db.drop();
});

describe("migrations", () => {
  it("bring a new database to the latest version", async () => {
    expect(await currentVersion(db.pool)).toBe(Math.max(...MIGRATIONS.map((m) => m.version)));
  });

  it("running them again changes nothing and does not fail", async () => {
    await expect(migrate(db.pool)).resolves.toBeUndefined();

    const applied = await rows<{ version: number }>(db.pool, "SELECT version FROM schema_migrations");
    expect(applied).toHaveLength(MIGRATIONS.length);
  });

  it("create the four tables", async () => {
    const tables = await rows<{ table_name: string }>(
      db.pool,
      "SELECT table_name AS table_name FROM information_schema.tables WHERE table_schema = DATABASE()"
    );
    const names = tables.map((t) => t.table_name.toLowerCase());

    expect(names).toEqual(expect.arrayContaining(["users", "refresh_tokens", "runs", "run_points"]));
  });

  it("the database itself refuses two accounts with the same email", async () => {
    await db.pool.execute("INSERT INTO users (email, password_hash) VALUES ('a@b.co', 'x')");

    await expect(db.pool.execute("INSERT INTO users (email, password_hash) VALUES ('a@b.co', 'y')")).rejects.toThrow(
      /Duplicate/i
    );
  });
});
