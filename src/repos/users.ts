import { execute, firstRow, isDuplicateKeyError } from "../db";
import type { Queryable } from "../db";

export type UserRow = { id: number; email: string; password_hash: string };

export class EmailTakenError extends Error {}

export async function createUser(db: Queryable, email: string, passwordHash: string): Promise<number> {
  try {
    const [result] = await db.execute("INSERT INTO users (email, password_hash) VALUES (?, ?)", [email, passwordHash]);
    return Number((result as { insertId: number }).insertId);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new EmailTakenError();
    throw error;
  }
}

export function findUserByEmail(db: Queryable, email: string): Promise<UserRow | null> {
  return firstRow<UserRow>(db, "SELECT id, email, password_hash FROM users WHERE email = ?", [email]);
}

export function findUserById(db: Queryable, id: number): Promise<UserRow | null> {
  return firstRow<UserRow>(db, "SELECT id, email, password_hash FROM users WHERE id = ?", [id]);
}

export async function deleteUser(db: Queryable, id: number): Promise<boolean> {
  return (await execute(db, "DELETE FROM users WHERE id = ?", [id])) > 0;
}
