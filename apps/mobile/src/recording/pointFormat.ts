import type { LocationObject } from "expo-location";

import type { Point } from "@/lib/types";

// One JSON object per line, with the same short field names the Python importer reads:
// t (Unix milliseconds, UTC), lat, lon, acc (metres), speed (metres per second).

/** Converts what the phone delivers into our own point shape. A negative speed means "unknown". */
export function locationsToPoints(locations: LocationObject[]): Point[] {
  return locations.map((location) => ({
    timestamp: location.timestamp,
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy,
    speed:
      location.coords.speed !== null && location.coords.speed >= 0 ? location.coords.speed : null,
  }));
}

/** The text file the analytics service reads: one JSON object per line. */
export function pointsToLines(points: Point[]): string {
  if (points.length === 0) return "";
  return (
    points
      .map((point) =>
        JSON.stringify({
          t: point.timestamp,
          lat: point.latitude,
          lon: point.longitude,
          acc: point.accuracy ?? null,
          speed: point.speed ?? null,
        })
      )
      .join("\n") + "\n"
  );
}

/** Reads a points file (the earlier version's format, and shared files). Damaged lines (for example one cut off by a crash) are skipped. */
export function parsePoints(text: string): Point[] {
  const points: Point[] = [];

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;

    try {
      const record = JSON.parse(line);
      if (
        typeof record?.t !== "number" ||
        typeof record?.lat !== "number" ||
        typeof record?.lon !== "number"
      ) {
        continue;
      }
      points.push({
        timestamp: record.t,
        latitude: record.lat,
        longitude: record.lon,
        accuracy: typeof record.acc === "number" ? record.acc : null,
        speed: typeof record.speed === "number" && record.speed >= 0 ? record.speed : null,
      });
    } catch {
      // not valid JSON: skip this line
    }
  }

  points.sort((a, b) => a.timestamp - b.timestamp);
  return points;
}
