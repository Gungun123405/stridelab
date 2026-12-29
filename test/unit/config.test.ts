import { describe, expect, it } from "vitest";

import { loadConfig } from "../../src/config";

const valid = {
  DB_USER: "stridelab",
  DB_PASSWORD: "pw",
  DB_NAME: "stridelab",
  JWT_ACCESS_SECRET: "a-test-secret-that-is-at-least-32-characters-long",
};

describe("configuration", () => {
  it("fills in defaults for what is optional", () => {
    const config = loadConfig(valid);

    expect(config.port).toBe(3000);
    expect(config.db.host).toBe("127.0.0.1");
    expect(config.accessTokenTtlSeconds).toBe(900);
    expect(config.refreshTokenTtlDays).toBe(30);
  });

  it("refuses to start without a database name", () => {
    expect(() => loadConfig({ ...valid, DB_NAME: undefined })).toThrow(/DB_NAME/);
  });

  it("refuses a short signing secret", () => {
    expect(() => loadConfig({ ...valid, JWT_ACCESS_SECRET: "short" })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it("reads numbers from text", () => {
    expect(loadConfig({ ...valid, PORT: "8080", ACCESS_TOKEN_TTL_SECONDS: "60" }).port).toBe(8080);
  });

  it("refuses a port that is not a number", () => {
    expect(() => loadConfig({ ...valid, PORT: "abc" })).toThrow(/PORT/);
  });

  it("database encryption is off unless asked for", () => {
    expect(loadConfig(valid).db.ssl).toBe("off");
  });

  it("accepts the three encryption modes and refuses anything else", () => {
    expect(loadConfig({ ...valid, DB_SSL: "skip-verify" }).db.ssl).toBe("skip-verify");
    expect(loadConfig({ ...valid, DB_SSL: "on" }).db.ssl).toBe("on");
    expect(() => loadConfig({ ...valid, DB_SSL: "maybe" })).toThrow(/DB_SSL/);
  });
});
