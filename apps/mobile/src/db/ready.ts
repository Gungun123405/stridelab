import { getDb } from "@/db/database";
import type { Db } from "@/db/db";
import { importLegacyData } from "@/db/legacyImport";

/**
 * For screens and the recorder: the database, after runs from the earlier file-based
 * version have been moved in. The background task uses getDb() directly.
 */
export async function getReadyDb(): Promise<Db> {
  await importLegacyData();
  return getDb();
}
