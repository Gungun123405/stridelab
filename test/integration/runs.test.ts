import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rows } from "../../src/db";
import {
  bearer,
  createTestDatabase,
  FAKE_RESULT,
  fakeAnalytics,
  makeApp,
  makePoints,
  makeRunBody,
  registerUser,
  RUN_ID,
  T0,
} from "../helpers";
import type { FakeAnalytics, Session, TestApp, TestDatabase } from "../helpers";

let db: TestDatabase;
let analytics: FakeAnalytics;
let app: TestApp;
let alice: Session;
let bob: Session;

beforeAll(async () => {
  db = await createTestDatabase();
  analytics = fakeAnalytics();
  app = makeApp(db, analytics);
  alice = await registerUser(app, "alice@example.com");
  bob = await registerUser(app, "bob@example.com");
});
afterAll(async () => {
  await db.drop();
});

const upload = (id: string, session: Session, body: unknown = makeRunBody()) =>
  request(app).put(`/runs/${id}`).set("Authorization", bearer(session)).send(body as object);

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("uploading a run", () => {
  it("needs a login", async () => {
    const response = await request(app).put(`/runs/${RUN_ID}`).send(makeRunBody());

    expect(response.status).toBe(401);
  });

  it("stores the run and returns it", async () => {
    const response = await upload(uuid(1), alice, makeRunBody(10));

    expect(response.status).toBe(201);
    expect(response.body.run).toMatchObject({
      id: uuid(1),
      startedAt: T0,
      endedAt: T0 + 50_000,
      pauses: [],
      pointCount: 10,
    });
  });

  it("asks the analytics service, and keeps its answer", async () => {
    analytics.mode = "ok";
    const before = analytics.calls.length;

    const response = await upload(uuid(2), alice);

    expect(analytics.calls.length).toBe(before + 1);
    expect(response.body.run.analysisStatus).toBe("done");
    expect(response.body.run.analysis).toEqual(FAKE_RESULT);
  });

  it("keeps the pauses", async () => {
    const body = { ...makeRunBody(10), pauses: [{ start: T0 + 10_000, end: T0 + 25_000 }] };

    const response = await upload(uuid(3), alice, body);

    expect(response.body.run.pauses).toEqual([{ start: T0 + 10_000, end: T0 + 25_000 }]);
  });

  it("uploading the same run again is safe: no duplicate, no second analysis", async () => {
    const id = uuid(4);
    const first = await upload(id, alice, makeRunBody(6));
    const callsAfterFirst = analytics.calls.length;

    const second = await upload(id, alice, makeRunBody(6));

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(analytics.calls.length).toBe(callsAfterFirst);
    const points = await request(app).get(`/runs/${id}/points`).set("Authorization", bearer(alice));
    expect(points.body.points).toHaveLength(6);
  });

  it("treats capital and small letters in the id as the same run", async () => {
    await upload(RUN_ID, alice);

    const response = await upload(RUN_ID.toUpperCase(), alice);

    expect(response.status).toBe(200);
    const stored = await rows<{ id: string }>(db.pool, "SELECT id FROM runs WHERE LOWER(id) = ?", [RUN_ID]);
    expect(stored).toHaveLength(1);
  });

  it("refuses an id that already belongs to another user, and does not leak it", async () => {
    const id = uuid(6);
    await upload(id, alice);

    const response = await upload(id, bob);

    expect(response.status).toBe(409);
    const read = await request(app).get(`/runs/${id}`).set("Authorization", bearer(bob));
    expect(read.status).toBe(404);
  });

  it("stores a long run completely", async () => {
    const body = { ...makeRunBody(1), endedAt: T0 + 2600 * 5000, points: makePoints(2600) };

    const response = await upload(uuid(7), alice, body);

    expect(response.status).toBe(201);
    expect(response.body.run.pointCount).toBe(2600);
    const [{ n }] = await rows<{ n: number }>(db.pool, "SELECT COUNT(*) AS n FROM run_points WHERE run_id = ?", [uuid(7)]);
    expect(Number(n)).toBe(2600);
  });
});

describe("refusing bad uploads", () => {
  async function expectRejected(id: string, body: unknown) {
    const response = await upload(id, alice, body);
    expect(response.status).toBe(400);
    const stored = await rows<{ id: string }>(db.pool, "SELECT id FROM runs WHERE id = ?", [id]);
    expect(stored).toHaveLength(0); // nothing half-saved
  }

  it("a run id that is not a UUID", async () => {
    const response = await upload("not-a-uuid", alice);
    expect(response.status).toBe(400);
  });

  it("an id built to attack the database", async () => {
    const response = await request(app)
      .put("/runs/1%27%3B%20DROP%20TABLE%20runs%3B--")
      .set("Authorization", bearer(alice))
      .send(makeRunBody());
    expect(response.status).toBe(400);
  });

  it("a latitude that does not exist", async () => {
    const body = makeRunBody();
    body.points[2].latitude = 123;
    await expectRejected(uuid(20), body);
  });

  it("two readings at the same time", async () => {
    const body = makeRunBody();
    body.points[1].timestamp = body.points[0].timestamp;
    await expectRejected(uuid(21), body);
  });

  it("times in seconds instead of milliseconds", async () => {
    const body = makeRunBody();
    body.startedAt = Math.floor(T0 / 1000);
    await expectRejected(uuid(22), body);
  });

  it("a run that ends before it starts", async () => {
    await expectRejected(uuid(23), { ...makeRunBody(), endedAt: T0 - 1000 });
  });

  it("a run with no points", async () => {
    await expectRejected(uuid(24), { ...makeRunBody(), points: [] });
  });

  it("more points than the limit", async () => {
    await expectRejected(uuid(25), { ...makeRunBody(), points: makePoints(50_001, 1) });
  });

  it("a body that is far too big", async () => {
    const response = await request(app)
      .put(`/runs/${uuid(26)}`)
      .set("Authorization", bearer(alice))
      .send({ junk: "x".repeat(9_000_000) });

    expect(response.status).toBe(413);
  });
});

describe("when the analytics service has trouble", () => {
  it("an unreachable service does not lose the upload: the run waits as pending", async () => {
    analytics.mode = "unavailable";

    const response = await upload(uuid(30), alice);

    expect(response.status).toBe(201);
    expect(response.body.run.analysisStatus).toBe("pending");
    expect(response.body.run.analysis).toBeNull();
  });

  it("the analysis can be retried later", async () => {
    analytics.mode = "unavailable";
    const id = uuid(31);
    await upload(id, alice);

    analytics.mode = "ok";
    const retry = await request(app).post(`/runs/${id}/analysis`).set("Authorization", bearer(alice));

    expect(retry.status).toBe(200);
    expect(retry.body.run.analysisStatus).toBe("done");
    expect(retry.body.run.analysis).toEqual(FAKE_RESULT);
  });

  it("data the service refuses is marked failed, with the reason", async () => {
    analytics.mode = "rejected";

    const response = await upload(uuid(32), alice);

    expect(response.status).toBe(201);
    expect(response.body.run.analysisStatus).toBe("failed");
    expect(response.body.run.analysis).toEqual({ error: "no usable points after cleaning" });
    analytics.mode = "ok";
  });

  it("nobody can retry someone else's analysis", async () => {
    const id = uuid(33);
    await upload(id, alice);

    const response = await request(app).post(`/runs/${id}/analysis`).set("Authorization", bearer(bob));

    expect(response.status).toBe(404);
  });
});

describe("reading runs", () => {
  it("lists only your own runs, newest first", async () => {
    const carol = await registerUser(app, "carol@example.com");
    await upload(uuid(40), carol, { ...makeRunBody(), startedAt: T0, endedAt: T0 + 60_000 });
    await upload(uuid(41), carol, { ...makeRunBody(), startedAt: T0 + 100_000, endedAt: T0 + 160_000 });

    const response = await request(app).get("/runs").set("Authorization", bearer(carol));

    expect(response.status).toBe(200);
    expect(response.body.runs.map((r: { id: string }) => r.id)).toEqual([uuid(41), uuid(40)]);
  });

  it("returns the points in time order with their fields", async () => {
    const id = uuid(42);
    const body = makeRunBody(3);
    await upload(id, alice, { ...body, points: [...body.points].reverse() });

    const response = await request(app).get(`/runs/${id}/points`).set("Authorization", bearer(alice));

    expect(response.body.points).toEqual(body.points);
  });

  it("does not show one user's run to another", async () => {
    const id = uuid(43);
    await upload(id, alice);

    for (const path of [`/runs/${id}`, `/runs/${id}/points`]) {
      const response = await request(app).get(path).set("Authorization", bearer(bob));
      expect(response.status).toBe(404);
    }
    const list = await request(app).get("/runs").set("Authorization", bearer(bob));
    expect(list.body.runs.map((r: { id: string }) => r.id)).not.toContain(id);
  });

  it("answers 404 for a run that does not exist", async () => {
    const response = await request(app).get(`/runs/${uuid(999)}`).set("Authorization", bearer(alice));

    expect(response.status).toBe(404);
  });
});

describe("deleting a run", () => {
  it("removes the run and all its points", async () => {
    const id = uuid(50);
    await upload(id, alice, makeRunBody(8));

    const response = await request(app).delete(`/runs/${id}`).set("Authorization", bearer(alice));

    expect(response.status).toBe(204);
    expect((await request(app).get(`/runs/${id}`).set("Authorization", bearer(alice))).status).toBe(404);
    const [{ n }] = await rows<{ n: number }>(db.pool, "SELECT COUNT(*) AS n FROM run_points WHERE run_id = ?", [id]);
    expect(Number(n)).toBe(0);
  });

  it("cannot delete someone else's run", async () => {
    const id = uuid(51);
    await upload(id, alice);

    const response = await request(app).delete(`/runs/${id}`).set("Authorization", bearer(bob));

    expect(response.status).toBe(404);
    expect((await request(app).get(`/runs/${id}`).set("Authorization", bearer(alice))).status).toBe(200);
  });

  it("deleting twice gives 404 the second time", async () => {
    const id = uuid(52);
    await upload(id, alice);
    await request(app).delete(`/runs/${id}`).set("Authorization", bearer(alice));

    const again = await request(app).delete(`/runs/${id}`).set("Authorization", bearer(alice));

    expect(again.status).toBe(404);
  });
});

describe("misc", () => {
  it("health check needs no login", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("unknown routes answer 404 in the same JSON shape", async () => {
    const response = await request(app).get("/nothing-here");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("not_found");
  });
});
