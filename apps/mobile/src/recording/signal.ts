import type { Point } from "@/lib/types";

export type Signal = "searching" | "good" | "weak" | "lost";

export const WEAK_ACCURACY_M = 30;
export const LOST_AFTER_S = 15;

export function describeSignal(points: Point[], now: number): Signal {
  const last = points[points.length - 1];
  if (!last) return "searching";
  if ((now - last.timestamp) / 1000 > LOST_AFTER_S) return "lost";
  if (last.accuracy != null && last.accuracy > WEAK_ACCURACY_M) return "weak";
  return "good";
}

export const SIGNAL_TEXT: Record<Signal, string> = {
  searching: "Searching for GPS...",
  good: "GPS signal good",
  weak: "Weak GPS signal",
  lost: "GPS signal lost",
};
