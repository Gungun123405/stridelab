import type { Config } from "./config";
import type { Pool } from "./db";
import { storeRefreshToken } from "./repos/refreshTokens";
import { newRefreshToken, signAccessToken } from "./tokens";

export type TokenResponse = {
  tokenType: "Bearer";
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
};

/** A new pair: a short-lived access token and a long-lived refresh token. */
export async function issueTokens(pool: Pool, config: Config, userId: number): Promise<TokenResponse> {
  const refresh = newRefreshToken();
  await storeRefreshToken(pool, userId, refresh.hash, config.refreshTokenTtlDays);
  return {
    tokenType: "Bearer",
    accessToken: signAccessToken(userId, config.jwtAccessSecret, config.accessTokenTtlSeconds),
    refreshToken: refresh.token,
    expiresIn: config.accessTokenTtlSeconds,
  };
}
