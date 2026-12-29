import type { PointBody } from "./validation";

/** The Python analytics service, seen from here. Tests replace it with a fake. */
export interface AnalyticsClient {
  analyze(points: PointBody[]): Promise<unknown>;
}

/** The service answered, but refused the data (for example: no usable points after cleaning). */
export class AnalyticsRejectedError extends Error {}
/** The service could not be reached, timed out, or failed. Worth trying again later. */
export class AnalyticsUnavailableError extends Error {}

export function createAnalyticsClient(
  baseUrl: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch
): AnalyticsClient {
  return {
    async analyze(points) {
      const body = points.map((point) => ({
        latitude: point.latitude,
        longitude: point.longitude,
        timestamp: new Date(point.timestamp).toISOString(),
        accuracy: point.accuracy ?? null,
        speed: point.speed ?? null,
      }));

      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/analyze/points`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        throw new AnalyticsUnavailableError(`analytics service unreachable: ${String(error)}`);
      }

      if (response.status === 422) {
        const detail = await response.json().catch(() => null);
        throw new AnalyticsRejectedError(typeof detail?.detail === "string" ? detail.detail : "data rejected");
      }
      if (!response.ok) {
        throw new AnalyticsUnavailableError(`analytics service answered ${response.status}`);
      }
      return response.json();
    },
  };
}
