// Each migration moves the database from version N-1 to N. The applied versions are
// recorded in the schema_migrations table. Never edit an old migration: add a new one.
// (MySQL cannot undo a half-finished CREATE TABLE, so each statement is applied in order
// and the version is recorded only after all of them succeeded.)

export type Migration = { version: number; statements: string[] };

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE users (
         id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
         email         VARCHAR(254) NOT NULL,
         password_hash VARCHAR(255) NOT NULL,
         created_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
         UNIQUE KEY users_email (email)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

      // Only a SHA-256 of each refresh token is stored, never the token itself.
      `CREATE TABLE refresh_tokens (
         id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
         user_id    BIGINT UNSIGNED NOT NULL,
         token_hash CHAR(64) NOT NULL,
         expires_at DATETIME(3) NOT NULL,
         revoked_at DATETIME(3) NULL,
         created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
         UNIQUE KEY refresh_tokens_hash (token_hash),
         KEY refresh_tokens_user (user_id),
         CONSTRAINT refresh_tokens_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

      // The id is created by the phone (a UUID). Uploading the same id twice cannot make two runs.
      `CREATE TABLE runs (
         id              CHAR(36) NOT NULL PRIMARY KEY,
         user_id         BIGINT UNSIGNED NOT NULL,
         started_at      BIGINT NOT NULL,
         ended_at        BIGINT NOT NULL,
         pauses          JSON NOT NULL,
         point_count     INT NOT NULL,
         analysis_status ENUM('pending', 'done', 'failed') NOT NULL DEFAULT 'pending',
         analysis        JSON NULL,
         uploaded_at     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
         KEY runs_user_started (user_id, started_at),
         CONSTRAINT runs_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

      `CREATE TABLE run_points (
         run_id CHAR(36) NOT NULL,
         t      BIGINT NOT NULL,
         lat    DOUBLE NOT NULL,
         lon    DOUBLE NOT NULL,
         acc    DOUBLE NULL,
         speed  DOUBLE NULL,
         PRIMARY KEY (run_id, t),
         CONSTRAINT run_points_run_fk FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ],
  },
];
