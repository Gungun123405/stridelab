import type { LocationObject } from "expo-location";

import type { Point } from "@/lib/types";

// One JSON object per line, with the same short field names the Python importer reads:
// t (Unix milliseconds, UTC), lat, lon, acc (metres), speed (metres per second).

export function locationsToLines(locations: LocationObject[]): string {
  if (locations.length === 0) return "";
  return (
    locations
      .map((location) =>
        JSON.stringify({
          t: location.timestamp,
          lat: location.coords.latitude,
          lon: location.coords.longitude,
          acc: location.coords.accuracy,
          speed: location.coords.speed,
        })
      )
      .join("\n") + "\n"
  );
}

/** Reads a points file. Damaged lines (for example one cut off by a crash) are skipped. */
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
