import { describe, expect, it } from "vitest";

import { hashRefreshToken, newRefreshToken, signAccessToken, verifyAccessToken } from "../../src/tokens";

const SECRET = "a-test-secret-that-is-at-least-32-characters-long";

describe("access tokens", () => {
  it("a fresh token verifies and gives back the user id", () => {
    const token = signAccessToken(42, SECRET, 60);

    expect(verifyAccessToken(token, SECRET)).toBe(42);
  });

  it("a token signed with another secret is rejected", () => {
    const token = signAccessToken(42, "another-secret-that-is-also-32-chars-long!!", 60);

    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });

  it("an expired token is rejected", () => {
    const token = signAccessToken(42, SECRET, -10);

    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });

  it("a token that was altered is rejected", () => {
    const token = signAccessToken(42, SECRET, 60);
    const [header, payload, signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "1", iss: "stridelab", exp: 9999999999 })).toString("base64url");

    expect(verifyAccessToken(`${header}.${forgedPayload}.${signature}`, SECRET)).toBeNull();
    expect(payload).not.toBe(forgedPayload);
  });

  it("garbage is rejected without throwing", () => {
    for (const junk of ["", "abc", "a.b.c", "Bearer x"]) {
      expect(verifyAccessToken(junk, SECRET)).toBeNull();
    }
  });
});

describe("refresh tokens", () => {
  it("each one is different and long enough to be unguessable", () => {
    const a = newRefreshToken();
    const b = newRefreshToken();

    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(40);
  });

  it("only the hash is meant to be stored, and it matches the token", () => {
    const { token, hash } = newRefreshToken();

    expect(hash).toBe(hashRefreshToken(token));
    expect(hash).not.toContain(token);
    expect(hash).toHaveLength(64);
  });
});
