import { firstRow, rows } from "./db";
import type { Pool } from "./db";
import { MIGRATIONS } from "./migrations";

export async function migrate(pool: Pool): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    INT NOT NULL PRIMARY KEY,
       applied_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
     ) ENGINE=InnoDB`
  );

  const applied = new Set((await rows<{ version: number }>(pool, "SELECT version FROM schema_migrations")).map((r) => r.version));

  for (const migration of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (applied.has(migration.version)) continue;
    for (const statement of migration.statements) {
      await pool.query(statement);
    }
    await pool.execute("INSERT INTO schema_migrations (version) VALUES (?)", [migration.version]);
  }
}

export async function currentVersion(pool: Pool): Promise<number> {
  const row = await firstRow<{ version: number | null }>(pool, "SELECT MAX(version) AS version FROM schema_migrations");
  return row?.version ?? 0;
}
