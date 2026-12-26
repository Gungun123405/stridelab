import type { Point } from "@/lib/types";
import { describeSignal } from "@/recording/signal";

const NOW = 1_800_000_000_000;

function point(secondsAgo: number, accuracy: number | null): Point {
  return { latitude: 0, longitude: 0, timestamp: NOW - secondsAgo * 1000, accuracy };
}

describe("GPS signal", () => {
  it("is searching until the first point arrives", () => {
    expect(describeSignal([], NOW)).toBe("searching");
  });

  it("is good for a recent, accurate point", () => {
    expect(describeSignal([point(3, 8)], NOW)).toBe("good");
  });

  it("is weak when the latest accuracy is poor", () => {
    expect(describeSignal([point(3, 45)], NOW)).toBe("weak");
  });

  it("is lost when no point has arrived for a while", () => {
    expect(describeSignal([point(40, 5)], NOW)).toBe("lost");
  });

  it("a missing accuracy does not count as weak", () => {
    expect(describeSignal([point(2, null)], NOW)).toBe("good");
  });
});
