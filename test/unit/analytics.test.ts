import { describe, expect, it } from "vitest";

import { AnalyticsRejectedError, AnalyticsUnavailableError, createAnalyticsClient } from "../../src/analytics";
import { makePoints } from "../helpers";

function fetchReturning(status: number, body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("analytics client", () => {
  it("returns the service's answer", async () => {
    const client = createAnalyticsClient("http://x", 1000, fetchReturning(200, { summary: { total_distance_m: 5 } }));

    expect(await client.analyze(makePoints(3))).toEqual({ summary: { total_distance_m: 5 } });
  });

  it("sends ISO timestamps and the field names the service expects", async () => {
    let sent: { url: string; body: unknown } | undefined;
    const spy = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)) };
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    await createAnalyticsClient("http://x/", 1000, spy).analyze(makePoints(1));

    expect(sent?.url).toBe("http://x/analyze/points");
    expect(sent?.body).toEqual([
      {
        latitude: 28.19,
        longitude: 76.63,
        timestamp: "2026-12-24T02:09:29.000Z",
        accuracy: 6.5,
        speed: 1.2,
      },
    ]);
  });

  it("a refusal of the data (422) is reported as rejected, with the reason", async () => {
    const client = createAnalyticsClient("http://x", 1000, fetchReturning(422, { detail: "no usable points after cleaning" }));

    await expect(client.analyze(makePoints(2))).rejects.toThrow(AnalyticsRejectedError);
    await expect(client.analyze(makePoints(2))).rejects.toThrow("no usable points");
  });

  it("a server error is reported as unavailable", async () => {
    const client = createAnalyticsClient("http://x", 1000, fetchReturning(500, {}));

    await expect(client.analyze(makePoints(2))).rejects.toThrow(AnalyticsUnavailableError);
  });

  it("a network failure is reported as unavailable", async () => {
    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    await expect(createAnalyticsClient("http://x", 1000, failing).analyze(makePoints(2))).rejects.toThrow(
      AnalyticsUnavailableError
    );
  });
});
