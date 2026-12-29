# StrideLab backend

Accounts, login tokens and run storage. The phone talks to this service; this service talks to MySQL and, privately, to the Python analytics service.

```
phone  ->  this backend  ->  MySQL
                |
                +--------->  Python analytics service (private)
```

## Setup (Windows PowerShell)

1. **MySQL.** Either install MySQL Community Server, or run `docker compose up -d` in this folder.
2. **Create the database and two users** (run in the MySQL shell as an admin):

```sql
CREATE DATABASE stridelab CHARACTER SET utf8mb4;
CREATE USER 'stridelab'@'localhost' IDENTIFIED BY 'change-me';
GRANT ALL PRIVILEGES ON stridelab.* TO 'stridelab'@'localhost';

-- A second user for the tests, which create and delete throwaway databases
CREATE USER 'stridelab_test'@'localhost' IDENTIFIED BY 'change-me-too';
GRANT ALL PRIVILEGES ON `stridelab\_test\_%`.* TO 'stridelab_test'@'localhost';
```

3. **Settings.** Copy `.env.example` to `.env` and fill it in. Generate the signing secret with:
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
   Keep `DB_SSL=skip-verify` for a MySQL on your own computer (see "Troubleshooting" below).
4. **Install and run:**

```powershell
npm install
npm run migrate     # creates the tables
npm run dev         # starts the server on the PORT from .env
```

## Tests

```powershell
npm run test:unit   # no database needed
$env:TEST_DB_USER = "stridelab_test"; $env:TEST_DB_PASSWORD = "change-me-too"; $env:TEST_DB_SSL = "skip-verify"
npm test            # unit tests plus integration tests against a real MySQL
```

Integration tests create a fresh, empty database for each test file and delete it afterwards.

## Troubleshooting

**"Server requested authentication using caching_sha2_password, which needs the server's RSA public key"**
MySQL 8 logs users in with `caching_sha2_password`, and the first login of a user must travel over an encrypted connection. Set `DB_SSL=skip-verify` in `.env`, and `TEST_DB_SSL=skip-verify` for the tests. This encrypts the connection without checking the server's certificate, which is fine for a database on your own computer. For a database on another machine, use `DB_SSL=on` (with `DB_SSL_CA_FILE` if the provider gives you a certificate file) so the certificate is checked.

**`psql` opened instead of MySQL.** `psql` is PostgreSQL. Open "MySQL Command Line Client" instead.

## Endpoints

| Method and path | Needs login | What it does |
|---|---|---|
| `GET /health` | no | Is the server up |
| `POST /auth/register` | no | `{email, password}` creates an account and logs in |
| `POST /auth/login` | no | `{email, password}` returns tokens |
| `POST /auth/refresh` | no | `{refreshToken}` returns a new pair; the old refresh token stops working |
| `POST /auth/logout` | no | `{refreshToken}` revokes it |
| `GET /auth/me` | yes | The logged-in user |
| `PUT /runs/:id` | yes | Upload a run. The id is a UUID made by the phone. Safe to repeat: 201 the first time, 200 after |
| `GET /runs` | yes | Your runs, newest first |
| `GET /runs/:id` | yes | One run, with its analysis |
| `GET /runs/:id/points` | yes | The run's points |
| `POST /runs/:id/analysis` | yes | Ask the analytics service again for a run whose analysis is pending |
| `DELETE /runs/:id` | yes | Delete a run and its points |

Send the access token as `Authorization: Bearer <token>`.

A run upload body:

```json
{
  "startedAt": 1798078169000,
  "endedAt": 1798078229000,
  "pauses": [{ "start": 1798078189000, "end": 1798078199000 }],
  "points": [
    { "timestamp": 1798078169000, "latitude": 28.19, "longitude": 76.63, "accuracy": 6.5, "speed": 1.2 }
  ]
}
```

All times are Unix milliseconds, UTC.

## Known limits

- The analytics service does not know about pauses yet, so a run with a pause shows extra distance in its analysis.
- Refresh tokens rotate, and reusing an old one logs the account out everywhere. A phone that retries a refresh after a lost response can trigger this.
- There is no password reset, email verification or account deletion endpoint yet.
- The rate limit counts per IP address. Behind a proxy it needs the `trust proxy` setting.
