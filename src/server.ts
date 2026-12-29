import { existsSync } from "node:fs";

import { createAnalyticsClient } from "./analytics";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createPool } from "./db";
import { migrate } from "./migrate";
import { createPasswordHasher } from "./passwords";

async function main() {
  if (existsSync(".env")) process.loadEnvFile(".env");

  const config = loadConfig();
  const pool = createPool(config.db);
  await migrate(pool); // creates or updates the tables; does nothing when they are current

  const app = createApp({
    pool,
    config,
    analytics: createAnalyticsClient(config.analyticsUrl, config.analyticsTimeoutMs),
    passwords: createPasswordHasher(),
  });

  const server = app.listen(config.port, () => {
    console.log(`StrideLab backend listening on http://localhost:${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
