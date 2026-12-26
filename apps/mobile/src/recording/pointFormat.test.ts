import type { LocationObject } from "expo-location";

import { locationsToLines, parsePoints } from "@/recording/pointFormat";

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

describe("point file format", () => {
  it("round-trips locations through the file format", () => {
    const text = locationsToLines([location(1_800_000_000_000, 8.5, 1.2), location(1_800_000_005_000, 9, 1.3)]);

    const points = parsePoints(text);

    expect(points).toHaveLength(2);
    expect(points[0]).toEqual({
      timestamp: 1_800_000_000_000,
      latitude: 28.19,
      longitude: 76.63,
      accuracy: 8.5,
      speed: 1.2,
    });
  });

  it("writes one JSON object per line, ending with a newline", () => {
    const text = locationsToLines([location(1, 5, 1), location(2, 5, 1)]);

    expect(text.endsWith("\n")).toBe(true);
    expect(text.trim().split("\n")).toHaveLength(2);
  });

  it("an empty batch writes nothing", () => {
    expect(locationsToLines([])).toBe("");
  });

  it("skips a damaged last line", () => {
    const good = locationsToLines([location(1_800_000_000_000, 5, 1)]);

    const points = parsePoints(good + '{"t": 18000');

    expect(points).toHaveLength(1);
  });

  it("skips lines with missing fields", () => {
    expect(parsePoints('{"t": 1800000000000, "lon": 76.6}\n')).toEqual([]);
  });

  it("treats a negative speed as unknown", () => {
    const points = parsePoints('{"t": 1800000000000, "lat": 1, "lon": 2, "acc": 5, "speed": -1}\n');

    expect(points[0].speed).toBeNull();
  });

  it("returns points sorted by time", () => {
    const text =
      '{"t": 1800000010000, "lat": 1, "lon": 2}\n{"t": 1800000000000, "lat": 1, "lon": 2}\n';

    const points = parsePoints(text);

    expect(points[0].timestamp).toBeLessThan(points[1].timestamp);
  });
});
