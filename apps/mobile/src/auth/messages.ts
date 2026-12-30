import { ApiError, NetworkError } from "@/auth/authClient";

export type AuthMode = "login" | "register";

/** Checks what can be checked before asking the server. Returns a message, or null if it looks fine. */
export function validateCredentials(email: string, password: string, mode: AuthMode): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid email address.";
  if (mode === "register" && password.length < 8) return "Choose a password of at least 8 characters.";
  if (password.length === 0) return "Enter your password.";
  return null;
}

/** Turns an error into a sentence for the person using the app. */
export function describeAuthError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "invalid_credentials":
        return "That email and password do not match.";
      case "email_taken":
        return "An account with this email already exists. Try logging in instead.";
      case "rate_limited":
        return "Too many attempts. Please wait a few minutes and try again.";
      case "invalid_request":
        return error.message;
      default:
        return `The server refused the request (${error.status}).`;
    }
  }
  if (error instanceof NetworkError) {
    return "Could not reach the server. Check your connection and the server address in Settings.";
  }
  return "Something went wrong. Please try again.";
}
