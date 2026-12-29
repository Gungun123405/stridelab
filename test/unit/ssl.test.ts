import { describe, expect, it } from "vitest";

import { sslOptions } from "../../src/db";

describe("database encryption settings", () => {
  it("off means no TLS at all", () => {
    expect(sslOptions("off")).toBeUndefined();
    expect(sslOptions()).toBeUndefined();
  });

  it("skip-verify encrypts but does not check the certificate", () => {
    expect(sslOptions("skip-verify")).toEqual({ rejectUnauthorized: false });
  });

  it("on encrypts and keeps certificate checking switched on", () => {
    const options = sslOptions("on");

    expect(options).toBeDefined();
    expect(options?.rejectUnauthorized).not.toBe(false);
  });
});
