import {
  ApiError,
  createAuthClient,
  NetworkError,
  NotSignedInError,
  type StoredSession,
  type TokenStore,
} from "@/auth/authClient";

const BASE = "http://server.test";
const USER = { id: 1, email: "runner@example.com" };

type Call = { path: string; method: string; body: any; token: string | null };
type Result = { status: number; body?: unknown } | "network-error";
type Handler = (call: Call) => Result | Promise<Result>;

/** A pretend server. Tests say how each route answers, and read back what was asked. */
function createFakeServer() {
  const calls: Call[] = [];
  const routes = new Map<string, Handler>();

  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = url.replace(BASE, "");
    const headers = init.headers as Record<string, string>;
    const call: Call = {
      path,
      method: init.method ?? "GET",
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      token: headers.Authorization ? headers.Authorization.replace("Bearer ", "") : null,
    };
    calls.push(call);

    const handler = routes.get(path);
    const result: Result = handler ? await handler(call) : { status: 404, body: { error: { code: "not_found", message: "no" } } };
    if (result === "network-error") throw new TypeError("Network request failed");
    return { status: result.status, ok: result.status >= 200 && result.status < 300, json: async () => result.body } as Response;
  }) as unknown as typeof fetch;

  return {
    fetchImpl,
    calls,
    on(path: string, handler: Handler) {
      routes.set(path, handler);
    },
    count: (path: string) => calls.filter((c) => c.path === path).length,
  };
}

function createMemoryStore(initial: StoredSession | null = null) {
  let saved = initial;
  const events: string[] = [];
  const store: TokenStore = {
    async load() {
      return saved;
    },
    async save(session) {
      events.push(`save:${session.refreshToken}`);
      saved = session;
    },
    async clear() {
      events.push("clear");
      saved = null;
    },
  };
  return { store, events, current: () => saved };
}

const tokens = (n: number) => ({ user: USER, accessToken: `access-${n}`, refreshToken: `refresh-${n}`, expiresIn: 900 });

function setup(initial: StoredSession | null = null) {
  const server = createFakeServer();
  const memory = createMemoryStore(initial);
  const client = createAuthClient({ baseUrl: BASE, store: memory.store, fetchImpl: server.fetchImpl });
  return { server, memory, client };
}

describe("logging in and registering", () => {
  it("login saves the refresh token and signs the user in", async () => {
    const { server, memory, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));

    await client.login("runner@example.com", "pw");

    expect(client.getState()).toEqual({ status: "signedIn", user: USER });
    expect(memory.current()).toEqual({ refreshToken: "refresh-1", user: USER });
  });

  it("registering works the same way", async () => {
    const { server, client } = setup();
    server.on("/auth/register", () => ({ status: 201, body: tokens(1) }));

    await client.register("runner@example.com", "long enough pw");

    expect(client.getState().status).toBe("signedIn");
  });

  it("sends the email and password to the server", async () => {
    const { server, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));

    await client.login("runner@example.com", "pw");

    expect(server.calls[0].body).toEqual({ email: "runner@example.com", password: "pw" });
  });

  it("a wrong password is an ApiError and nothing is saved", async () => {
    const { server, memory, client } = setup();
    server.on("/auth/login", () => ({ status: 401, body: { error: { code: "invalid_credentials", message: "Invalid email or password." } } }));

    await expect(client.login("a@b.co", "bad")).rejects.toMatchObject({ status: 401, code: "invalid_credentials" });
    expect(memory.current()).toBeNull();
    expect(client.getState().status).toBe("loading");
  });

  it("no connection is a NetworkError", async () => {
    const { server, client } = setup();
    server.on("/auth/login", () => "network-error");

    await expect(client.login("a@b.co", "pw")).rejects.toBeInstanceOf(NetworkError);
  });

  it("if the login cannot be stored securely, the login fails and nothing is signed in", async () => {
    const server = createFakeServer();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    const failingStore: TokenStore = {
      load: async () => null,
      save: async () => {
        throw new Error("keystore unavailable");
      },
      clear: async () => {},
    };
    const client = createAuthClient({ baseUrl: BASE, store: failingStore, fetchImpl: server.fetchImpl });

    await expect(client.login("a@b.co", "pw")).rejects.toThrow("keystore unavailable");
    expect(client.getState().status).not.toBe("signedIn");
  });
});

describe("opening the app", () => {
  it("with nothing saved, the user is signed out", async () => {
    const { client } = setup();

    await client.restore();

    expect(client.getState()).toEqual({ status: "signedOut" });
  });

  it("with a saved login, the user is signed in without any network call", async () => {
    const { server, client } = setup({ refreshToken: "refresh-1", user: USER });

    await client.restore();

    expect(client.getState()).toEqual({ status: "signedIn", user: USER });
    expect(server.calls).toHaveLength(0);
  });

  it("a store that fails to read means signed out, not a crash", async () => {
    const broken: TokenStore = {
      load: async () => {
        throw new Error("unreadable");
      },
      save: async () => {},
      clear: async () => {},
    };
    const client = createAuthClient({ baseUrl: BASE, store: broken, fetchImpl: createFakeServer().fetchImpl });

    await client.restore();

    expect(client.getState()).toEqual({ status: "signedOut" });
  });
});

describe("requests that need a login", () => {
  async function signedIn() {
    const ctx = setup();
    ctx.server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    await ctx.client.login("runner@example.com", "pw");
    return ctx;
  }

  it("carry the access token", async () => {
    const { server, client } = await signedIn();
    server.on("/auth/me", () => ({ status: 200, body: { user: USER } }));

    const response = await client.authorizedFetch("/auth/me");

    expect(response.status).toBe(200);
    expect(server.calls.at(-1)?.token).toBe("access-1");
  });

  it("an expired access token is renewed and the request is repeated", async () => {
    const { server, memory, client } = await signedIn();
    server.on("/auth/me", (call) => (call.token === "access-2" ? { status: 200, body: { user: USER } } : { status: 401 }));
    server.on("/auth/refresh", () => ({ status: 200, body: tokens(2) }));

    const response = await client.authorizedFetch("/auth/me");

    expect(response.status).toBe(200);
    expect(server.count("/auth/refresh")).toBe(1);
    expect(memory.current()?.refreshToken).toBe("refresh-2");
  });

  it("the new refresh token is saved BEFORE the repeated request is sent", async () => {
    const { server, memory, client } = await signedIn();
    const order: string[] = [];
    server.on("/auth/me", (call) => {
      order.push(`me:${call.token}`);
      return call.token === "access-2" ? { status: 200 } : { status: 401 };
    });
    server.on("/auth/refresh", () => ({ status: 200, body: tokens(2) }));
    const before = memory.events.length;

    await client.authorizedFetch("/auth/me");

    expect(memory.events.slice(before)).toEqual(["save:refresh-2"]);
    expect(order).toEqual(["me:access-1", "me:access-2"]);
  });

  it("five requests that all find the token expired share ONE renewal", async () => {
    const { server, client } = await signedIn();
    server.on("/auth/me", (call) => (call.token === "access-2" ? { status: 200 } : { status: 401 }));
    server.on("/auth/refresh", async () => {
      await new Promise((resolve) => setTimeout(resolve, 20)); // slow enough for all five to overlap
      return { status: 200, body: tokens(2) };
    });

    const responses = await Promise.all(Array.from({ length: 5 }, () => client.authorizedFetch("/auth/me")));

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(server.count("/auth/refresh")).toBe(1);
  });

  it("a refresh token the server no longer accepts signs the user out", async () => {
    const { server, memory, client } = await signedIn();
    server.on("/auth/me", () => ({ status: 401 }));
    server.on("/auth/refresh", () => ({ status: 401, body: { error: { code: "invalid_refresh_token", message: "x" } } }));

    await expect(client.authorizedFetch("/auth/me")).rejects.toBeInstanceOf(NotSignedInError);

    expect(client.getState()).toEqual({ status: "signedOut" });
    expect(memory.current()).toBeNull();
  });

  it("no signal while renewing keeps the user signed in", async () => {
    const { server, memory, client } = await signedIn();
    server.on("/auth/me", () => ({ status: 401 }));
    server.on("/auth/refresh", () => "network-error");

    await expect(client.authorizedFetch("/auth/me")).rejects.toBeInstanceOf(NetworkError);

    expect(client.getState().status).toBe("signedIn");
    expect(memory.current()?.refreshToken).toBe("refresh-1");
  });

  it("a server error while renewing keeps the user signed in", async () => {
    const { server, client } = await signedIn();
    server.on("/auth/me", () => ({ status: 401 }));
    server.on("/auth/refresh", () => ({ status: 500 }));

    await expect(client.authorizedFetch("/auth/me")).rejects.toBeInstanceOf(NetworkError);

    expect(client.getState().status).toBe("signedIn");
  });

  it("repeats a request only once, so a server that keeps saying 401 cannot cause a loop", async () => {
    const { server, client } = await signedIn();
    server.on("/auth/me", () => ({ status: 401 }));
    server.on("/auth/refresh", () => ({ status: 200, body: tokens(2) }));

    const response = await client.authorizedFetch("/auth/me");

    expect(response.status).toBe(401);
    expect(server.count("/auth/me")).toBe(2);
    expect(server.count("/auth/refresh")).toBe(1);
  });

  it("after reopening the app, the first request renews the login by itself", async () => {
    const { server, client } = setup({ refreshToken: "refresh-1", user: USER });
    server.on("/auth/refresh", () => ({ status: 200, body: tokens(2) }));
    server.on("/auth/me", (call) => (call.token === "access-2" ? { status: 200 } : { status: 401 }));
    await client.restore();

    const response = await client.authorizedFetch("/auth/me");

    expect(response.status).toBe(200);
    expect(server.count("/auth/refresh")).toBe(1);
    expect(server.calls.filter((c) => c.path === "/auth/me")).toHaveLength(1); // no wasted 401 first
  });

  it("refuse to run when nobody is signed in", async () => {
    const { client } = setup();
    await client.restore();

    await expect(client.authorizedFetch("/auth/me")).rejects.toBeInstanceOf(NotSignedInError);
  });
});

describe("logging out", () => {
  it("signs out and clears the saved login at once, and tells the server", async () => {
    const { server, memory, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    server.on("/auth/logout", () => ({ status: 204 }));
    await client.login("a@b.co", "pw");

    await client.logout();

    expect(client.getState()).toEqual({ status: "signedOut" });
    expect(memory.current()).toBeNull();
    expect(server.calls.at(-1)).toMatchObject({ path: "/auth/logout", body: { refreshToken: "refresh-1" } });
  });

  it("works with no signal", async () => {
    const { server, memory, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    server.on("/auth/logout", () => "network-error");
    await client.login("a@b.co", "pw");

    await expect(client.logout()).resolves.toBeUndefined();

    expect(client.getState()).toEqual({ status: "signedOut" });
    expect(memory.current()).toBeNull();
  });

  it("after logging out, the old access token is no longer used", async () => {
    const { server, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    server.on("/auth/logout", () => ({ status: 204 }));
    await client.login("a@b.co", "pw");
    await client.logout();

    await expect(client.authorizedFetch("/auth/me")).rejects.toBeInstanceOf(NotSignedInError);
  });
});

describe("checking the server", () => {
  it("reports a reachable server", async () => {
    const { server, client } = setup();
    server.on("/health", () => ({ status: 200, body: { status: "ok" } }));

    expect(await client.checkServer()).toEqual({ ok: true, message: "The server is reachable." });
  });

  it("reports an unreachable server instead of throwing", async () => {
    const { server, client } = setup();
    server.on("/health", () => "network-error");

    const result = await client.checkServer();

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Could not reach the server/);
  });

  it("subscribers are told when the state changes", async () => {
    const { server, client } = setup();
    server.on("/auth/login", () => ({ status: 200, body: tokens(1) }));
    let notified = 0;
    const unsubscribe = client.subscribe(() => (notified += 1));

    await client.login("a@b.co", "pw");
    unsubscribe();
    await client.logout();

    expect(notified).toBe(1);
  });
});

// Keeps the ApiError export exercised so a rename cannot go unnoticed.
it("ApiError carries the status and code", () => {
  const error = new ApiError(409, "email_taken", "x");

  expect([error.status, error.code]).toEqual([409, "email_taken"]);
});
