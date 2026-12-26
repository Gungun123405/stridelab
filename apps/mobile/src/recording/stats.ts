import type { PauseInterval, Point } from "@/lib/types";

// A TypeScript port of the Python analytics rules (haversine, cleaning, moving time),
// so the numbers on the phone match what the service will say later.

export const MAX_ACCURACY_M = 50;
export const MAX_SPEED_M_S = 12;
export const MIN_MOVING_SPEED_M_S = 0.5;
export const MAX_GAP_S = 60;
export const PACE_WINDOW_S = 30;
export const PACE_STALE_S = 15;
const EARTH_RADIUS_M = 6371000;

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaPhi = toRadians(lat2 - lat1);
  const deltaLambda = toRadians(lon2 - lon1);

  const a =
    Math.sin(deltaPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Drops poor-accuracy points, duplicates and impossible jumps. Input must be in time order. */
export function cleanPoints(points: Point[]): Point[] {
  const kept: Point[] = [];

  for (const point of points) {
    if (point.accuracy != null && point.accuracy > MAX_ACCURACY_M) continue;

    const last = kept[kept.length - 1];
    if (last) {
      const seconds = (point.timestamp - last.timestamp) / 1000;
      if (seconds <= 0) continue;
      const metres = haversineMeters(last.latitude, last.longitude, point.latitude, point.longitude);
      if (metres / seconds > MAX_SPEED_M_S) continue;
    }
    kept.push(point);
  }
  return kept;
}

/** True if the time between two points overlaps a pause, so the gap must not count as distance. */
export function crossesPause(fromMs: number, toMs: number, pauses: PauseInterval[]): boolean {
  return pauses.some((pause) => {
    const end = pause.end ?? Infinity;
    return pause.start < toMs && fromMs < end;
  });
}

export type RunStats = {
  distanceM: number;
  movingTimeS: number;
  /** Smoothed over the last 30 seconds. Null when standing still or when the signal is stale. */
  currentPaceSPerKm: number | null;
  /** Moving time divided by distance. Null until there is enough distance to mean something. */
  averagePaceSPerKm: number | null;
  pointsUsed: number;
};

type Segment = { endMs: number; metres: number; seconds: number };

export function computeStats(rawPoints: Point[], pauses: PauseInterval[], now: number): RunStats {
  const points = cleanPoints(rawPoints);
  const segments: Segment[] = [];
  let distanceM = 0;
  let movingTimeS = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (crossesPause(a.timestamp, b.timestamp, pauses)) continue;

    const seconds = (b.timestamp - a.timestamp) / 1000;
    const metres = haversineMeters(a.latitude, a.longitude, b.latitude, b.longitude);
    distanceM += metres;
    if (seconds <= MAX_GAP_S && metres / seconds >= MIN_MOVING_SPEED_M_S) {
      movingTimeS += seconds;
    }
    segments.push({ endMs: b.timestamp, metres, seconds });
  }

  let currentPaceSPerKm: number | null = null;
  const last = points[points.length - 1];
  if (last && (now - last.timestamp) / 1000 <= PACE_STALE_S) {
    const windowStart = last.timestamp - PACE_WINDOW_S * 1000;
    let windowMetres = 0;
    let windowSeconds = 0;
    for (const segment of segments) {
      if (segment.endMs > windowStart && segment.seconds <= MAX_GAP_S) {
        windowMetres += segment.metres;
        windowSeconds += segment.seconds;
      }
    }
    if (windowSeconds > 0 && windowMetres / windowSeconds >= MIN_MOVING_SPEED_M_S) {
      currentPaceSPerKm = windowSeconds / (windowMetres / 1000);
    }
  }

  const averagePaceSPerKm =
    distanceM >= 10 && movingTimeS > 0 ? movingTimeS / (distanceM / 1000) : null;

  return { distanceM, movingTimeS, currentPaceSPerKm, averagePaceSPerKm, pointsUsed: points.length };
}
