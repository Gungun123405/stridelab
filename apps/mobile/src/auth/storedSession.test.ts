import { parseStoredSession } from "@/auth/storedSession";

describe("reading the saved login", () => {
  it("reads a valid session", () => {
    const text = JSON.stringify({ refreshToken: "abc", user: { id: 7, email: "a@b.co" } });

    expect(parseStoredSession(text)).toEqual({ refreshToken: "abc", user: { id: 7, email: "a@b.co" } });
  });

  it("nothing saved means not signed in", () => {
    expect(parseStoredSession(null)).toBeNull();
    expect(parseStoredSession("")).toBeNull();
  });

  it("damaged or unexpected content means not signed in, without crashing", () => {
    for (const text of ["not json", "{}", "[]", "null", '{"refreshToken": ""}', '{"refreshToken": "x", "user": {"id": "7"}}']) {
      expect(parseStoredSession(text)).toBeNull();
    }
  });

  it("keeps only the fields it knows", () => {
    const text = JSON.stringify({ refreshToken: "abc", user: { id: 1, email: "a@b.co", extra: "x" }, other: 1 });

    expect(parseStoredSession(text)).toEqual({ refreshToken: "abc", user: { id: 1, email: "a@b.co" } });
  });
});
