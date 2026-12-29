import { describe, expect, it } from "vitest";

import { credentialsSchema, runBodySchema, uuidSchema } from "../../src/validation";
import { makeRunBody, T0 } from "../helpers";

describe("credentials", () => {
  it("the email is trimmed and lower-cased", () => {
    const parsed = credentialsSchema.parse({ email: "  Runner@Example.COM ", password: "long enough password" });

    expect(parsed.email).toBe("runner@example.com");
  });

  it("rejects a bad email, a short password and a huge password", () => {
    expect(credentialsSchema.safeParse({ email: "not-an-email", password: "long enough password" }).success).toBe(false);
    expect(credentialsSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
    expect(credentialsSchema.safeParse({ email: "a@b.co", password: "x".repeat(129) }).success).toBe(false);
  });
});

describe("run ids", () => {
  it("accepts a UUID and rejects anything else", () => {
    expect(uuidSchema.safeParse("3f2b8c1e-5d4a-4e7b-9c1d-0a1b2c3d4e5f").success).toBe(true);
    expect(uuidSchema.safeParse("1; DROP TABLE runs").success).toBe(false);
    expect(uuidSchema.safeParse("sample-1").success).toBe(false);
  });
});

describe("run body", () => {
  it("accepts a normal run", () => {
    expect(runBodySchema.safeParse(makeRunBody()).success).toBe(true);
  });

  it("rejects a run that ends before it starts", () => {
    const run = { ...makeRunBody(), endedAt: T0 - 1 };

    expect(runBodySchema.safeParse(run).success).toBe(false);
  });

  it("rejects timestamps in seconds instead of milliseconds", () => {
    const run = makeRunBody();
    run.startedAt = Math.floor(T0 / 1000);

    expect(runBodySchema.safeParse(run).success).toBe(false);
  });

  it("rejects out-of-range coordinates", () => {
    const run = makeRunBody();
    run.points[0].latitude = 91;

    expect(runBodySchema.safeParse(run).success).toBe(false);
  });

  it("rejects negative accuracy and speed but accepts null", () => {
    const negative = makeRunBody();
    negative.points[0].accuracy = -1;
    const missing = makeRunBody();
    (missing.points[0] as { accuracy: number | null }).accuracy = null;
    (missing.points[0] as { speed: number | null }).speed = null;

    expect(runBodySchema.safeParse(negative).success).toBe(false);
    expect(runBodySchema.safeParse(missing).success).toBe(true);
  });

  it("rejects duplicate timestamps and empty point lists", () => {
    const duplicate = makeRunBody();
    duplicate.points[1].timestamp = duplicate.points[0].timestamp;

    expect(runBodySchema.safeParse(duplicate).success).toBe(false);
    expect(runBodySchema.safeParse({ ...makeRunBody(), points: [] }).success).toBe(false);
  });

  it("rejects a pause that ends before it starts", () => {
    const run = { ...makeRunBody(), pauses: [{ start: T0 + 2000, end: T0 + 1000 }] };

    expect(runBodySchema.safeParse(run).success).toBe(false);
  });
});
