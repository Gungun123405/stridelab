import { ApiError, NetworkError } from "@/auth/authClient";
import { describeAuthError, validateCredentials } from "@/auth/messages";

describe("checking the form before asking the server", () => {
  it("accepts a normal email and password", () => {
    expect(validateCredentials("runner@example.com", "longenough", "register")).toBeNull();
    expect(validateCredentials("runner@example.com", "x", "login")).toBeNull();
  });

  it("rejects an email that cannot be one", () => {
    for (const email of ["", "runner", "runner@", "@example.com", "run ner@example.com"]) {
      expect(validateCredentials(email, "longenough", "login")).toMatch(/email/i);
    }
  });

  it("registering needs at least 8 characters, logging in does not check length", () => {
    expect(validateCredentials("a@b.co", "short", "register")).toMatch(/8 characters/);
    expect(validateCredentials("a@b.co", "short", "login")).toBeNull();
  });

  it("an empty password is refused", () => {
    expect(validateCredentials("a@b.co", "", "login")).toMatch(/password/i);
  });

  it("surrounding spaces in the email are ignored", () => {
    expect(validateCredentials("  a@b.co  ", "longenough", "login")).toBeNull();
  });
});

describe("explaining errors to the person", () => {
  it("wrong credentials", () => {
    expect(describeAuthError(new ApiError(401, "invalid_credentials", "x"))).toMatch(/do not match/);
  });

  it("email already taken", () => {
    expect(describeAuthError(new ApiError(409, "email_taken", "x"))).toMatch(/already exists/);
  });

  it("too many attempts", () => {
    expect(describeAuthError(new ApiError(429, "rate_limited", "x"))).toMatch(/Too many attempts/);
  });

  it("no connection mentions the server address", () => {
    expect(describeAuthError(new NetworkError())).toMatch(/server address/);
  });

  it("anything unexpected gets a general message and no technical detail", () => {
    expect(describeAuthError(new Error("TypeError: undefined is not a function"))).toBe(
      "Something went wrong. Please try again."
    );
  });
});
