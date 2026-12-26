import { Directory, File, Paths } from "expo-file-system";

import type { ActiveRun, FinishedRunMeta, Point } from "@/lib/types";
import { parsePoints } from "@/recording/pointFormat";

// Everything lives in the document directory, which the system does not clear.
//   active-run.json          the run being recorded right now (small)
//   runs/<id>.jsonl          its points, one JSON object per line
//   runs/<id>.meta.json      written once the run is finished
// Stage 4 replaces these files with a SQLite database.

function runsDirectory(): Directory {
  const directory = new Directory(Paths.document, "runs");
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

const activeRunFile = () => new File(Paths.document, "active-run.json");
export const pointsFileFor = (id: string) => new File(runsDirectory(), `${id}.jsonl`);
const metaFileFor = (id: string) => new File(runsDirectory(), `${id}.meta.json`);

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

function writeText(file: File, text: string): void {
  if (!file.exists) file.create();
  file.writeSync(text); // replaces the previous content
}

export function readActiveRun(): ActiveRun | null {
  const file = activeRunFile();
  if (!file.exists) return null;
  try {
    const parsed: unknown = JSON.parse(file.textSync());
    return isActiveRun(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeActiveRun(run: ActiveRun): void {
  writeText(activeRunFile(), JSON.stringify(run));
}

export function clearActiveRun(): void {
  const file = activeRunFile();
  if (file.exists) file.delete();
}

export function appendPoints(id: string, text: string): void {
  const file = pointsFileFor(id);
  if (!file.exists) file.create();
  file.writeSync(text, { append: true });
}

export function readPoints(id: string): Point[] {
  const file = pointsFileFor(id);
  return file.exists ? parsePoints(file.textSync()) : [];
}

export function writeRunMeta(meta: FinishedRunMeta): void {
  writeText(metaFileFor(meta.id), JSON.stringify(meta));
}

export function hasRunMeta(id: string): boolean {
  return metaFileFor(id).exists;
}

export function deleteRunFiles(id: string): void {
  for (const file of [pointsFileFor(id), metaFileFor(id)]) {
    if (file.exists) file.delete();
  }
}

function isFinishedRunMeta(value: unknown): value is FinishedRunMeta {
  if (typeof value !== "object" || value === null) return false;
  const run = value as Record<string, unknown>;
  return (
    typeof run.id === "string" &&
    typeof run.startedAt === "number" &&
    typeof run.endedAt === "number" &&
    Array.isArray(run.pauses)
  );
}

/** Finished runs, newest first. Stage 4 replaces this with a database query. */
export function listFinishedRuns(): FinishedRunMeta[] {
  const runs: FinishedRunMeta[] = [];
  for (const entry of runsDirectory().list()) {
    if (!(entry instanceof File) || !entry.name.endsWith(".meta.json")) continue;
    try {
      const parsed: unknown = JSON.parse(entry.textSync());
      if (isFinishedRunMeta(parsed)) runs.push(parsed);
    } catch {
      // a damaged file: skip it
    }
  }
  return runs.sort((a, b) => b.startedAt - a.startedAt);
}

export function readRunMeta(id: string): FinishedRunMeta | null {
  const file = metaFileFor(id);
  if (!file.exists) return null;
  try {
    const parsed: unknown = JSON.parse(file.textSync());
    return isFinishedRunMeta(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
