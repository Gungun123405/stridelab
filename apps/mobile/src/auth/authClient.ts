import type { AuthUser, StoredSession } from "@/auth/storedSession";

export type { AuthUser, StoredSession };

export interface TokenStore {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

export type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; user: AuthUser };

/** The server answered with an error (wrong password, email taken, too many attempts...). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The server could not be reached: no signal, wrong address, timeout. */
export class NetworkError extends Error {
  constructor(message = "Could not reach the server.") {
    super(message);
    this.name = "NetworkError";
  }
}

/** There is no valid login any more. The app has already moved to the login screen. */
export class NotSignedInError extends Error {
  constructor() {
    super("You are not signed in.");
    this.name = "NotSignedInError";
  }
}

export type AuthClientOptions = {
  baseUrl: string;
  store: TokenStore;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

type RequestInit2 = { method?: string; body?: unknown };
type TokenResponse = { user: AuthUser; accessToken: string; refreshToken: string };
type RefreshOutcome = "ok" | "invalid" | "offline";

export function createAuthClient(options: AuthClientOptions) {
  const { baseUrl, store, timeoutMs = 15000 } = options;
  const fetchImpl = options.fetchImpl ?? fetch;

  let state: AuthState = { status: "loading" };
  const listeners = new Set<() => void>();

  // The short-lived access token lives only in memory. The refresh token is on disk, in secure storage.
  let accessToken: string | null = null;
  let session: StoredSession | null = null;
  let refreshing: Promise<RefreshOutcome> | null = null;

  function setState(next: AuthState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  async function send(path: string, init: RequestInit2 & { token?: string | null } = {}): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(`${baseUrl}${path}`, {
        method: init.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
    } catch (error) {
      throw new NetworkError(`Could not reach the server (${String(error)}).`);
    } finally {
      clearTimeout(timer);
    }
  }

  async function toApiError(response: Response): Promise<ApiError> {
    let code = "http_error";
    let message = `The request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (body?.error) {
        code = body.error.code ?? code;
        message = body.error.message ?? message;
      }
    } catch {
      // the answer was not JSON
    }
    return new ApiError(response.status, code, message);
  }

  async function signOutLocally() {
    accessToken = null;
    session = null;
    await store.clear();
    setState({ status: "signedOut" });
  }

  async function authenticate(path: "/auth/login" | "/auth/register", email: string, password: string) {
    const response = await send(path, { method: "POST", body: { email, password } });
    if (!response.ok) throw await toApiError(response);

    const data = (await response.json()) as TokenResponse;
    const next: StoredSession = { refreshToken: data.refreshToken, user: data.user };
    await store.save(next); // if the phone cannot store it securely, the login fails here
    session = next;
    accessToken = data.accessToken;
    setState({ status: "signedIn", user: data.user });
  }

  /**
   * Trades the refresh token for a new pair. Only ONE exchange runs at a time: the server
   * treats a refresh token used twice as stolen and logs the account out everywhere, so
   * simultaneous requests must share a single exchange.
   */
  function refreshTokens(): Promise<RefreshOutcome> {
    if (!refreshing) {
      refreshing = doRefresh().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  }

  async function doRefresh(): Promise<RefreshOutcome> {
    const current = session;
    if (!current) return "invalid";

    let response: Response;
    try {
      response = await send("/auth/refresh", { method: "POST", body: { refreshToken: current.refreshToken } });
    } catch {
      return "offline"; // no signal: stay signed in, try again later
    }

    if (response.status === 401) {
      // Only sign out if nobody logged in or out while we were waiting.
      if (session?.refreshToken === current.refreshToken) await signOutLocally();
      return "invalid";
    }
    if (!response.ok) return "offline"; // a server problem is not a reason to log the user out

    const data = (await response.json()) as TokenResponse;
    const next: StoredSession = { refreshToken: data.refreshToken, user: current.user };
    // The old refresh token is already useless, so the new one is saved before anything else happens.
    await store.save(next);
    session = next;
    accessToken = data.accessToken;
    return "ok";
  }

  async function ensureTokens() {
    const outcome = await refreshTokens();
    if (outcome === "invalid") throw new NotSignedInError();
    if (outcome === "offline") throw new NetworkError("Could not renew the login: the server is unreachable.");
  }

  return {
    getState: () => state,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Called once when the app opens. It does not need the network, so a runner without signal can still record. */
    async restore() {
      if (state.status !== "loading") return;
      try {
        const stored = await store.load();
        if (stored) {
          session = stored;
          setState({ status: "signedIn", user: stored.user });
        } else {
          setState({ status: "signedOut" });
        }
      } catch {
        setState({ status: "signedOut" });
      }
    },

    login: (email: string, password: string) => authenticate("/auth/login", email, password),
    register: (email: string, password: string) => authenticate("/auth/register", email, password),

    /** Signs out on this phone at once, then tells the server if it can. */
    async logout() {
      const token = session?.refreshToken;
      await signOutLocally();
      if (!token) return;
      try {
        await send("/auth/logout", { method: "POST", body: { refreshToken: token } });
      } catch {
        // offline: the refresh token simply expires on its own
      }
    },

    /**
     * A request to the backend with the login attached. If the access token has expired,
     * the login is renewed and the request is repeated once.
     */
    async authorizedFetch(path: string, init: RequestInit2 = {}): Promise<Response> {
      if (state.status !== "signedIn") throw new NotSignedInError();
      if (!accessToken) await ensureTokens();

      const first = await send(path, { ...init, token: accessToken });
      if (first.status !== 401) return first;

      await ensureTokens();
      return send(path, { ...init, token: accessToken });
    },

    async checkServer(): Promise<{ ok: boolean; message: string }> {
      try {
        const response = await send("/health");
        return response.ok
          ? { ok: true, message: "The server is reachable." }
          : { ok: false, message: `The server answered ${response.status}.` };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}

export type AuthClient = ReturnType<typeof createAuthClient>;
