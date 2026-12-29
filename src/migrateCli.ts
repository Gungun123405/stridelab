import { existsSync } from "node:fs";

import { loadConfig } from "./config";
import { createPool } from "./db";
import { currentVersion, migrate } from "./migrate";

async function main() {
  if (existsSync(".env")) process.loadEnvFile(".env");

  const pool = createPool(loadConfig().db);
  try {
    await migrate(pool);
    console.log(`Database is at version ${await currentVersion(pool)}.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
