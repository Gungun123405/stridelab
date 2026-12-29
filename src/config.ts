import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(""),
  DB_NAME: z.string().min(1),
  // off: no encryption. on: encrypted, and the server's certificate must be trusted.
  // skip-verify: encrypted, but the certificate is not checked (for a MySQL on your own computer).
  DB_SSL: z.enum(["off", "on", "skip-verify"]).default("off"),
  // Optional: a certificate authority file, for a hosted database that needs one.
  DB_SSL_CA_FILE: z.string().min(1).optional(),

  JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  ANALYTICS_URL: z.string().min(1).default("http://127.0.0.1:8000"),
  ANALYTICS_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
});

export type Config = {
  port: number;
  db: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
    ssl: "off" | "on" | "skip-verify";
    sslCaFile?: string;
  };
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  analyticsUrl: string;
  analyticsTimeoutMs: number;
  authRateLimitMax: number;
};

/** Reads and checks the environment once, at startup. A bad setting stops the server immediately. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration:\n${problems.join("\n")}`);
  }

  const e = parsed.data;
  return {
    port: e.PORT,
    db: {
      host: e.DB_HOST,
      port: e.DB_PORT,
      user: e.DB_USER,
      password: e.DB_PASSWORD,
      database: e.DB_NAME,
      ssl: e.DB_SSL,
      sslCaFile: e.DB_SSL_CA_FILE,
    },
    jwtAccessSecret: e.JWT_ACCESS_SECRET,
    accessTokenTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: e.REFRESH_TOKEN_TTL_DAYS,
    analyticsUrl: e.ANALYTICS_URL,
    analyticsTimeoutMs: e.ANALYTICS_TIMEOUT_MS,
    authRateLimitMax: e.AUTH_RATE_LIMIT_MAX,
  };
}
