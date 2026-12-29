import { describe, expect, it } from "vitest";

import { createPasswordHasher } from "../../src/passwords";

const hasher = createPasswordHasher(2 ** 10); // small cost: fast tests

describe("password hashing", () => {
  it("the stored text does not contain the password", async () => {
    const stored = await hasher.hash("correct horse battery");

    expect(stored).not.toContain("correct horse battery");
    expect(stored.startsWith("scrypt$")).toBe(true);
  });

  it("the right password verifies", async () => {
    const stored = await hasher.hash("correct horse battery");

    expect(await hasher.verify("correct horse battery", stored)).toBe(true);
  });

  it("a wrong password does not verify", async () => {
    const stored = await hasher.hash("correct horse battery");

    expect(await hasher.verify("correct horse batterz", stored)).toBe(false);
  });

  it("the same password gives a different hash each time (random salt)", async () => {
    const first = await hasher.hash("same password");
    const second = await hasher.hash("same password");

    expect(first).not.toBe(second);
    expect(await hasher.verify("same password", first)).toBe(true);
    expect(await hasher.verify("same password", second)).toBe(true);
  });

  it("a hash made with a different cost still verifies", async () => {
    const stored = await createPasswordHasher(2 ** 11).hash("hello world 123");

    expect(await hasher.verify("hello world 123", stored)).toBe(true);
  });

  it("garbage in the database never verifies and never throws", async () => {
    for (const stored of ["", "plain-text", "scrypt$x$8$1$abc$def", "scrypt$1024$8$1$AAAA$AAAA", "md5$1$2$3$4$5"]) {
      expect(await hasher.verify("anything", stored)).toBe(false);
    }
  });

  it("unicode passwords are treated the same however they were typed", async () => {
    const composed = "caf\u00e9-password";
    const decomposed = "cafe\u0301-password";
    const stored = await hasher.hash(composed);

    expect(await hasher.verify(decomposed, stored)).toBe(true);
  });
});
