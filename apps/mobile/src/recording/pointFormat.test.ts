import type { LocationObject } from "expo-location";

import { locationsToPoints, parsePoints, pointsToLines } from "@/recording/pointFormat";

function location(timestamp: number, accuracy: number | null, speed: number | null): LocationObject {
  return {
    timestamp,
    coords: {
      latitude: 28.19,
      longitude: 76.63,
      altitude: null,
      accuracy,
      altitudeAccuracy: null,
      heading: null,
      speed,
    },
  };
}

describe("converting what the phone delivers", () => {
  it("keeps time, position, accuracy and speed", () => {
    const points = locationsToPoints([location(1_800_000_000_000, 8.5, 1.2)]);

    expect(points).toEqual([
      { timestamp: 1_800_000_000_000, latitude: 28.19, longitude: 76.63, accuracy: 8.5, speed: 1.2 },
    ]);
  });

  it("treats a negative speed as unknown", () => {
    expect(locationsToPoints([location(1, 5, -1)])[0].speed).toBeNull();
  });

  it("keeps a missing accuracy as null", () => {
    expect(locationsToPoints([location(1, null, 1)])[0].accuracy).toBeNull();
  });

  it("an empty batch gives no points", () => {
    expect(locationsToPoints([])).toEqual([]);
  });
});

describe("the points text file", () => {
  it("round-trips through the file format", () => {
    const original = locationsToPoints([location(1_800_000_000_000, 8.5, 1.2), location(1_800_000_005_000, 9, 1.3)]);

    expect(parsePoints(pointsToLines(original))).toEqual(original);
  });

  it("writes one JSON object per line, ending with a newline", () => {
    const text = pointsToLines(locationsToPoints([location(1, 5, 1), location(2, 5, 1)]));

    expect(text.endsWith("\n")).toBe(true);
    expect(text.trim().split("\n")).toHaveLength(2);
  });

  it("uses the field names the Python importer reads", () => {
    const line = pointsToLines(locationsToPoints([location(1_800_000_000_000, 5, 1)])).trim();

    expect(Object.keys(JSON.parse(line)).sort()).toEqual(["acc", "lat", "lon", "speed", "t"]);
  });

  it("an empty list writes nothing", () => {
    expect(pointsToLines([])).toBe("");
  });

  it("skips a damaged last line", () => {
    const good = pointsToLines(locationsToPoints([location(1_800_000_000_000, 5, 1)]));

    expect(parsePoints(good + '{"t": 18000')).toHaveLength(1);
  });

  it("skips lines with missing fields", () => {
    expect(parsePoints('{"t": 1800000000000, "lon": 76.6}\n')).toEqual([]);
  });

  it("returns points sorted by time", () => {
    const text = '{"t": 1800000010000, "lat": 1, "lon": 2}\n{"t": 1800000000000, "lat": 1, "lon": 2}\n';

    const points = parsePoints(text);

    expect(points[0].timestamp).toBeLessThan(points[1].timestamp);
  });
});
