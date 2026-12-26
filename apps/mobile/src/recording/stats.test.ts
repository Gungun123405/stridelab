import type { PauseInterval, Point } from "@/lib/types";
import { cleanPoints, computeStats, crossesPause, haversineMeters } from "@/recording/stats";

const START = 1_800_000_000_000;
const EARTH_RADIUS_M = 6371000;

/** A point on the equator, distanceM east of the origin, seconds after START. */
function pointAt(distanceM: number, seconds: number, accuracy: number | null = null): Point {
  return {
    latitude: 0,
    longitude: ((distanceM / EARTH_RADIUS_M) * 180) / Math.PI,
    timestamp: START + seconds * 1000,
    accuracy,
  };
}

function run(...pairs: [number, number][]): Point[] {
  return pairs.map(([distance, seconds]) => pointAt(distance, seconds));
}

// A steady 3 m/s, a point every 5 seconds: 45 s long, 135 m
const STEADY: [number, number][] = Array.from({ length: 10 }, (_, i) => [15 * i, 5 * i]);

describe("haversine", () => {
  it("one degree of latitude is about 111.2 km", () => {
    expect(haversineMeters(0, 0, 1, 0)).toBeCloseTo((EARTH_RADIUS_M * Math.PI) / 180, 0);
  });

  it("the same point is zero metres away", () => {
    expect(haversineMeters(28, 77, 28, 77)).toBe(0);
  });
});

describe("cleanPoints", () => {
  it("keeps a clean run unchanged", () => {
    const points = run(...STEADY);

    expect(cleanPoints(points)).toEqual(points);
  });

  it("drops a point with poor accuracy", () => {
    const points = [pointAt(0, 0, 5), pointAt(15, 5, 100), pointAt(30, 10, 5)];

    expect(cleanPoints(points)).toHaveLength(2);
  });

  it("drops an impossible jump and recovers afterwards", () => {
    const points = run([0, 0], [15, 5], [500, 10], [45, 15]);

    const cleaned = cleanPoints(points);

    expect(cleaned).toHaveLength(3);
    expect(cleaned[2]).toEqual(points[3]);
  });

  it("drops a duplicate timestamp", () => {
    const points = run([0, 0], [5, 0], [15, 5]);

    expect(cleanPoints(points)).toHaveLength(2);
  });
});

describe("crossesPause", () => {
  const pauses: PauseInterval[] = [{ start: START + 10_000, end: START + 130_000 }];

  it("is false for a pair before the pause", () => {
    expect(crossesPause(START, START + 5_000, pauses)).toBe(false);
  });

  it("is true for a pair that spans the pause", () => {
    expect(crossesPause(START + 10_000, START + 135_000, pauses)).toBe(true);
  });

  it("is false for a pair after the pause", () => {
    expect(crossesPause(START + 130_000, START + 135_000, pauses)).toBe(false);
  });

  it("treats a pause that has not ended as lasting forever", () => {
    expect(crossesPause(START + 20_000, START + 25_000, [{ start: START + 10_000, end: null }])).toBe(true);
  });
});

describe("computeStats", () => {
  it("a steady run is moving the whole time", () => {
    const stats = computeStats(run(...STEADY), [], START + 46_000);

    expect(stats.distanceM).toBeCloseTo(135, 0);
    expect(stats.movingTimeS).toBeCloseTo(45, 5);
    expect(stats.averagePaceSPerKm).toBeCloseTo(45 / 0.135, 0);
    expect(stats.pointsUsed).toBe(10);
  });

  it("time spent standing still is not moving time", () => {
    const points = run([0, 0], [15, 5], [30, 10], [30, 15], [30, 20], [30, 25], [45, 30]);

    const stats = computeStats(points, [], START + 31_000);

    expect(stats.movingTimeS).toBeCloseTo(15, 5);
  });

  it("distance walked during a pause is not counted", () => {
    // 30 m, then a 2-minute pause during which the user walks 300 m, then 30 m more
    const points = run([0, 0], [15, 5], [30, 10], [330, 131], [345, 136], [360, 141]);
    const pauses: PauseInterval[] = [{ start: START + 11_000, end: START + 130_000 }];

    const stats = computeStats(points, pauses, START + 142_000);

    expect(stats.distanceM).toBeCloseTo(60, 0);
    expect(stats.movingTimeS).toBeCloseTo(20, 5);
  });

  it("current pace follows the last 30 seconds", () => {
    const stats = computeStats(run(...STEADY), [], START + 46_000);

    expect(stats.currentPaceSPerKm).toBeCloseTo(1000 / 3, 0);
  });

  it("current pace is unknown when the signal is stale", () => {
    const stats = computeStats(run(...STEADY), [], START + 120_000);

    expect(stats.currentPaceSPerKm).toBeNull();
  });

  it("current pace is unknown while standing still", () => {
    const points = run([0, 0], [0, 5], [0, 10], [0, 15]);

    expect(computeStats(points, [], START + 16_000).currentPaceSPerKm).toBeNull();
  });

  it("has no average pace before there is enough distance", () => {
    const stats = computeStats(run([0, 0], [3, 5]), [], START + 6_000);

    expect(stats.averagePaceSPerKm).toBeNull();
  });

  it("ignores a poor-accuracy point", () => {
    const points = [pointAt(0, 0, 5), pointAt(500, 5, 100), pointAt(15, 10, 5), pointAt(30, 15, 5)];

    const stats = computeStats(points, [], START + 16_000);

    expect(stats.pointsUsed).toBe(3);
    expect(stats.distanceM).toBeCloseTo(30, 0);
  });

  it("handles no points at all", () => {
    const stats = computeStats([], [], START);

    expect(stats).toEqual({
      distanceM: 0,
      movingTimeS: 0,
      currentPaceSPerKm: null,
      averagePaceSPerKm: null,
      pointsUsed: 0,
    });
  });
});
