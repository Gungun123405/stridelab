import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Passwords are never stored. We store the result of scrypt, a deliberately slow and
// memory-hungry function, with a random salt per user. The stored text carries its own
// settings (scrypt$N$r$p$salt$hash), so the cost can be raised later without breaking old hashes.

const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const MAX_MEMORY = 128 * 1024 * 1024;

export type PasswordHasher = {
  hash(password: string): Promise<string>;
  verify(password: string, stored: string): Promise<boolean>;
};

function derive(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r, p, maxmem: MAX_MEMORY }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/** `cost` is the scrypt N parameter (a power of two). Tests use a small one to stay fast. */
export function createPasswordHasher(cost = 2 ** 15): PasswordHasher {
  return {
    async hash(password) {
      const salt = randomBytes(SALT_BYTES);
      const key = await derive(password, salt, cost, 8, 1);
      return ["scrypt", cost, 8, 1, salt.toString("base64"), key.toString("base64")].join("$");
    },

    async verify(password, stored) {
      const parts = stored.split("$");
      if (parts.length !== 6 || parts[0] !== "scrypt") return false;

      const [, n, r, p, saltText, keyText] = parts;
      const N = Number(n);
      const R = Number(r);
      const P = Number(p);
      if (![N, R, P].every(Number.isInteger) || N < 2 || (N & (N - 1)) !== 0) return false;

      const expected = Buffer.from(keyText, "base64");
      if (expected.length !== KEY_LENGTH) return false;

      try {
        const actual = await derive(password, Buffer.from(saltText, "base64"), N, R, P);
        return timingSafeEqual(actual, expected); // constant-time comparison
      } catch {
        return false;
      }
    },
  };
}
