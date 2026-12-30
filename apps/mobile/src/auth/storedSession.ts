export type AuthUser = { id: number; email: string };

/** What is kept on the phone between launches. The access token is never stored. */
export type StoredSession = { refreshToken: string; user: AuthUser };

/** Reads the saved text back into a session. Anything that does not look right is treated as "not signed in". */
export function parseStoredSession(text: string | null): StoredSession | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    if (
      typeof value?.refreshToken === "string" &&
      value.refreshToken.length > 0 &&
      Number.isInteger(value?.user?.id) &&
      typeof value?.user?.email === "string"
    ) {
      return { refreshToken: value.refreshToken, user: { id: value.user.id, email: value.user.email } };
    }
  } catch {
    // not JSON
  }
  return null;
}
