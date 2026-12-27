import { Directory, File, Paths } from "expo-file-system";

import type { ImportedRun } from "@/db/runRepo";
import type { ActiveRun, FinishedRunMeta, Point } from "@/lib/types";
import { parsePoints } from "@/recording/pointFormat";

// The first version of the recorder saved runs as files:
//   active-run.json, runs/<id>.jsonl (points), runs/<id>.meta.json (finished runs).
// This module only READS and DELETES those files, so they can be moved into the database.

export type LegacyRun = { run: ImportedRun; points: Point[]; files: File[] };

function readJson(file: File): unknown {
  try {
    return JSON.parse(file.textSync());
  } catch {
    return null;
  }
}

function isFinishedMeta(value: unknown): value is FinishedRunMeta {
  if (typeof value !== "object" || value === null) return false;
  const run = value as Record<string, unknown>;
  return (
    typeof run.id === "string" &&
    typeof run.startedAt === "number" &&
    typeof run.endedAt === "number" &&
    Array.isArray(run.pauses)
  );
}

function isActiveRun(value: unknown): value is ActiveRun {
  if (typeof value !== "object" || value === null) return false;
  const run = value as Record<string, unknown>;
  return (
    typeof run.id === "string" &&
    typeof run.startedAt === "number" &&
    (run.status === "recording" || run.status === "paused" || run.status === "interrupted") &&
    Array.isArray(run.pauses)
  );
}

function pointsOf(directory: Directory, id: string): { points: Point[]; file: File | null } {
  const file = new File(directory, `${id}.jsonl`);
  return file.exists ? { points: parsePoints(file.textSync()), file } : { points: [], file: null };
}

export function readLegacyRuns(): LegacyRun[] {
  const legacy: LegacyRun[] = [];
  const directory = new Directory(Paths.document, "runs");

  if (directory.exists) {
    for (const entry of directory.list()) {
      if (!(entry instanceof File) || !entry.name.endsWith(".meta.json")) continue;
      const meta = readJson(entry);
      if (!isFinishedMeta(meta)) continue;

      const { points, file } = pointsOf(directory, meta.id);
      legacy.push({
        run: {
          id: meta.id,
          startedAt: meta.startedAt,
          endedAt: meta.endedAt,
          status: "finished",
          syncStatus: meta.syncStatus ?? "pending",
          recovered: meta.recovered === true,
          pauses: meta.pauses,
        },
        points,
        files: file ? [entry, file] : [entry],
      });
    }
  }

  const activeFile = new File(Paths.document, "active-run.json");
  if (activeFile.exists) {
    const active = readJson(activeFile);
    if (isActiveRun(active)) {
      const { points, file } = pointsOf(directory, active.id);
      legacy.push({
        run: {
          id: active.id,
          startedAt: active.startedAt,
          endedAt: null,
          status: active.status,
          syncStatus: "pending",
          recovered: false,
          pauses: active.pauses,
        },
        points,
        files: file ? [activeFile, file] : [activeFile],
      });
    }
  }

  return legacy;
}

export function deleteLegacyFiles(files: File[]): void {
  for (const file of files) {
    if (file.exists) file.delete();
  }
}
