import type { RunStatus, SyncStatus } from "@/lib/types";

/** Stored times are UTC milliseconds. Convert to local time only here, for display. */
export function formatDateTime(milliseconds: number): string {
  return new Date(milliseconds).toLocaleString();
}

export function formatDuration(startedAt: number, endedAt: number | null): string {
  if (endedAt === null) return "in progress";
  const total = Math.max(0, Math.round((endedAt - startedAt) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export const STATUS_LABEL: Record<RunStatus, string> = {
  recording: "Recording",
  paused: "Paused",
  interrupted: "Interrupted",
  finished: "Finished",
};

export const SYNC_LABEL: Record<SyncStatus, string> = {
  pending: "Waiting to upload",
  uploading: "Uploading",
  synced: "Uploaded",
  failed: "Upload failed",
};

/** A running clock: m:ss, or h:mm:ss from one hour. */
export function formatClock(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatPace(secondsPerKm: number | null): string {
  if (secondsPerKm === null || !Number.isFinite(secondsPerKm) || secondsPerKm > 3600) return "--:--";
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatKm(metres: number): string {
  return (metres / 1000).toFixed(2);
}
