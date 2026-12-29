import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rows } from "../../src/db";
import { countActiveRefreshTokens } from "../../src/repos/refreshTokens";
import { signAccessToken } from "../../src/tokens";
import { bearer, createTestDatabase, fakeAnalytics, makeApp, registerUser, TEST_SECRET } from "../helpers";
import type { TestApp, TestDatabase } from "../helpers";

let db: TestDatabase;
let app: TestApp;

beforeAll(async () => {
  db = await createTestDatabase();
  app = makeApp(db, fakeAnalytics());
});
afterAll(async () => {
  await db.drop();
});

const PASSWORD = "correct horse battery";

describe("registering", () => {
  it("creates an account and logs the user in", async () => {
    const response = await request(app).post("/auth/register").send({ email: "first@example.com", password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe("first@example.com");
    expect(response.body.tokenType).toBe("Bearer");
    expect(response.body.accessToken).toBeTruthy();
    expect(response.body.refreshToken).toBeTruthy();
    expect(response.body.expiresIn).toBe(900);
  });

  it("the token it returns works on a protected route", async () => {
    const session = await registerUser(app, "me@example.com");

    const response = await request(app).get("/auth/me").set("Authorization", bearer(session));

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({ id: session.userId, email: "me@example.com" });
  });

  it("stores a hash, never the password", async () => {
    await registerUser(app, "hashed@example.com", "my very secret password");

    const [user] = await rows<{ password_hash: string }>(db.pool, "SELECT password_hash FROM users WHERE email = ?", [
      "hashed@example.com",
    ]);

    expect(user.password_hash.startsWith("scrypt$")).toBe(true);
    expect(user.password_hash).not.toContain("my very secret password");
  });

  it("treats the email without regard to capitals or spaces", async () => {
    await registerUser(app, "Mixed.Case@Example.com");

    const login = await request(app).post("/auth/login").send({ email: "  mixed.case@example.COM ", password: PASSWORD });

    expect(login.status).toBe(200);
  });

  it("refuses an email that is already registered, however it is written", async () => {
    await registerUser(app, "taken@example.com");

    const response = await request(app).post("/auth/register").send({ email: "TAKEN@example.com", password: PASSWORD });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("email_taken");
  });

  it("refuses a bad email and a short password with a 400", async () => {
    const badEmail = await request(app).post("/auth/register").send({ email: "nope", password: PASSWORD });
    const shortPassword = await request(app).post("/auth/register").send({ email: "short@example.com", password: "abc" });
    const noBody = await request(app).post("/auth/register");

    expect(badEmail.status).toBe(400);
    expect(shortPassword.status).toBe(400);
    expect(noBody.status).toBe(400);
  });

  it("answers a body that is not JSON with a 400, not a crash", async () => {
    const response = await request(app).post("/auth/register").set("Content-Type", "application/json").send("{not json");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("invalid_json");
  });
});

describe("logging in", () => {
  it("works with the right password", async () => {
    await registerUser(app, "login@example.com");

    const response = await request(app).post("/auth/login").send({ email: "login@example.com", password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBeTruthy();
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await registerUser(app, "exists@example.com");

    const wrongPassword = await request(app).post("/auth/login").send({ email: "exists@example.com", password: "wrong password!" });
    const unknownEmail = await request(app).post("/auth/login").send({ email: "ghost@example.com", password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });
});

describe("protected routes", () => {
  it("refuse a request with no token", async () => {
    expect((await request(app).get("/auth/me")).status).toBe(401);
  });

  it("refuse a garbage token", async () => {
    expect((await request(app).get("/auth/me").set("Authorization", "Bearer garbage")).status).toBe(401);
  });

  it("refuse an expired token", async () => {
    const session = await registerUser(app, "expired@example.com");
    const expired = signAccessToken(session.userId, TEST_SECRET, -10);

    const response = await request(app).get("/auth/me").set("Authorization", `Bearer ${expired}`);

    expect(response.status).toBe(401);
  });

  it("refuse a token signed with another secret", async () => {
    const forged = signAccessToken(1, "some-other-secret-that-is-long-enough-123", 60);

    expect((await request(app).get("/auth/me").set("Authorization", `Bearer ${forged}`)).status).toBe(401);
  });
});

describe("refreshing a login", () => {
  it("trades a refresh token for a new pair", async () => {
    const session = await registerUser(app, "refresh@example.com");

    const response = await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    expect(response.status).toBe(200);
    expect(response.body.refreshToken).not.toBe(session.refreshToken);

    const me = await request(app).get("/auth/me").set("Authorization", `Bearer ${response.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it("an old refresh token stops working once it has been used", async () => {
    const session = await registerUser(app, "rotate@example.com");
    await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    const again = await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    expect(again.status).toBe(401);
  });

  it("reusing an old token logs the whole account out of every device", async () => {
    const session = await registerUser(app, "stolen@example.com");
    const rotated = await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken }); // the replay
    const useNewOne = await request(app).post("/auth/refresh").send({ refreshToken: rotated.body.refreshToken });

    expect(useNewOne.status).toBe(401);
    expect(await countActiveRefreshTokens(db.pool, session.userId)).toBe(0);
  });

  it("refuses an unknown token", async () => {
    const response = await request(app).post("/auth/refresh").send({ refreshToken: "x".repeat(43) });

    expect(response.status).toBe(401);
  });

  it("refuses an expired refresh token", async () => {
    const session = await registerUser(app, "oldtoken@example.com");
    await db.pool.execute("UPDATE refresh_tokens SET expires_at = '2000-01-01 00:00:00' WHERE user_id = ?", [session.userId]);

    const response = await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    expect(response.status).toBe(401);
  });
});

describe("logging out", () => {
  it("makes the refresh token useless", async () => {
    const session = await registerUser(app, "logout@example.com");

    const logout = await request(app).post("/auth/logout").send({ refreshToken: session.refreshToken });
    const refresh = await request(app).post("/auth/refresh").send({ refreshToken: session.refreshToken });

    expect(logout.status).toBe(204);
    expect(refresh.status).toBe(401);
  });

  it("is safe to repeat, and safe with a token that does not exist", async () => {
    const session = await registerUser(app, "twice@example.com");

    await request(app).post("/auth/logout").send({ refreshToken: session.refreshToken });
    const second = await request(app).post("/auth/logout").send({ refreshToken: session.refreshToken });
    const unknown = await request(app).post("/auth/logout").send({ refreshToken: "never-existed" });

    expect(second.status).toBe(204);
    expect(unknown.status).toBe(204);
  });
});

describe("guessing passwords", () => {
  it("is slowed down: after too many attempts the server says 429", async () => {
    const limited = makeApp(db, fakeAnalytics(), { authRateLimitMax: 3 });
    const attempt = () => request(limited).post("/auth/login").send({ email: "someone@example.com", password: "guess number one" });

    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await attempt()).status);

    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses.slice(3)).toEqual([429, 429]);
  });
});
