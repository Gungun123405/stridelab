import { execute, firstRow, withTransaction } from "../db";
import type { Pool, Queryable } from "../db";

type TokenRow = { id: number; user_id: number; revoked: number; expired: number };

export function storeRefreshToken(db: Queryable, userId: number, tokenHash: string, ttlDays: number): Promise<number> {
  return execute(
    db,
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? DAY))`,
    [userId, tokenHash, ttlDays]
  );
}

/**
 * Trades an old refresh token for a new one, in one transaction. The old one stops working.
 * Returns the user id, or null if the token is unknown, expired or revoked.
 * A token that was already used is a warning sign (a stolen copy, or a replay), so every
 * refresh token of that user is revoked and they must log in again.
 */
export async function rotateRefreshToken(
  pool: Pool,
  oldHash: string,
  newHash: string,
  ttlDays: number
): Promise<number | null> {
  return withTransaction(pool, async (tx) => {
    const row = await firstRow<TokenRow>(
      tx,
      `SELECT id, user_id,
              (revoked_at IS NOT NULL) AS revoked,
              (expires_at <= UTC_TIMESTAMP(3)) AS expired
       FROM refresh_tokens WHERE token_hash = ? FOR UPDATE`,
      [oldHash]
    );
    if (!row) return null;

    if (Number(row.revoked) === 1) {
      await execute(tx, "UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL", [
        row.user_id,
      ]);
      return null;
    }
    if (Number(row.expired) === 1) return null;

    await execute(tx, "UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ?", [row.id]);
    await storeRefreshToken(tx, row.user_id, newHash, ttlDays);
    return row.user_id;
  });
}

/** Logging out: the token stops working. Safe to repeat. */
export async function revokeRefreshToken(db: Queryable, tokenHash: string): Promise<void> {
  await execute(db, "UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP(3) WHERE token_hash = ? AND revoked_at IS NULL", [
    tokenHash,
  ]);
}

export async function countActiveRefreshTokens(db: Queryable, userId: number): Promise<number> {
  const row = await firstRow<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)",
    [userId]
  );
  return Number(row?.n ?? 0);
}
