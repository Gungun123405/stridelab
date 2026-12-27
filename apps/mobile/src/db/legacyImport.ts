import { getDb } from "@/db/database";
import { deleteLegacyFiles, readLegacyRuns } from "@/db/legacyFiles";
import { importRun } from "@/db/runRepo";

let importing: Promise<void> | null = null;

/**
 * Moves runs saved by the file-based version into the database, once per app launch.
 * A file is deleted only after its run is safely in the database. Anything that fails
 * stays on disk and is tried again next time.
 */
export function importLegacyData(): Promise<void> {
  if (!importing) {
    importing = (async () => {
      const db = await getDb();
      for (const legacy of readLegacyRuns()) {
        try {
          const outcome = await importRun(db, legacy.run, legacy.points);
          if (outcome !== "blocked") deleteLegacyFiles(legacy.files);
        } catch (error) {
          console.warn(`Could not import run ${legacy.run.id}:`, error);
        }
      }
    })().catch((error) => {
      importing = null; // try again later
      console.warn("Legacy import failed:", error);
    });
  }
  return importing;
}
