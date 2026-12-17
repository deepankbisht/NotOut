# 100xCricket

Roll historical IPL squads, draft a playing XI, and face 14 randomly drawn historical opponents. Eight wins earn a semifinal spot, followed by a final if you win your semifinal. Both knockout opponents come from the 90+/100 strength pool.

## Run locally

Use the patched Node.js 24 LTS runtime in `.nvmrc` or a later 24.x patch. The minimum versions track the [December 2026 Node.js security releases](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases). With nvm, run `nvm install` and `nvm use` from the checkout.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run check` for TypeScript validation and `npm run build` for a production build. Run that build with `npm start`.

## Verify a change

```sh
npx playwright install chromium webkit firefox
npm audit --audit-level=high
npm audit signatures
npm run check
npm test
```

`npm run test:unit` checks the draft rules, season ratings, archive totals, simulation figures, playback, and request parsing. The integration suite checks the production API, saved runs, and concurrent retries. Chromium covers all three draft modes, mobile navigation, ranking tabs, a complete Ultra fast tournament, both teams’ scorecards and replay. The load suite simulates 128 independent daily sessions and checks that each browser gets its own result, including a rank outside the first 100 entries.

To run one application suite, use `npm run test:app -- --project=integration` or substitute `e2e`, `android`, `iphone`, `laptop`, or `load`. The application suites start a production build on `127.0.0.1:3210` with a disposable SQLite database. Device tests use Chromium with Pixel touch settings, WebKit with iPhone touch settings and desktop Firefox. Check a real phone on staging as well, particularly file downloads, clipboard permissions and keyboard interactions.

`npm run test:release` copies the standalone build to a separate directory, checks its assets and historical scorecards, submits a Daily Draft and verifies that it survives a server restart. It also checks cookie handling with a configured HTTPS origin over an internal HTTP connection. It requires an existing build and runs automatically as part of `npm test`.

## Draft rules

- Draft from all 166 franchise-season squads across the 2008–2026 IPL seasons.
- Pick 11 distinct cricketers with one designated wicketkeeper, at least five bowling options, and up to four overseas players. Bowlers, all-rounders, and batters count as bowling options when they delivered at least 12 legal balls in the selected IPL season. Arrange the batting order and name a captain, whose rating carries 1.5× weight in the team rating.
- Fill the top order (1–3), middle order (4–7), and lower order (8–11). Pick a player and select a highlighted slot on the pitch or in the batting order. Each player can only bat at a position they occupied in a regular innings for that franchise and season. Drag or select two slots to move or swap players.
- Set the bowling order separately. The first five eligible players form the match rotation, with the first two opening and returning late.
- In Solo and Daily Draft, roll a franchise-season roster and take exactly one player. You have three re-rolls and can undo your latest pick. Solo also has a Blind draft that hides ratings and statistics. Free Draft supports search across all squads and seasons, Quick fill and shared XIs. Refreshing clears unfinished picks.
- The Daily Draft uses the same roll sequence for everyone and allows one ranked run per browser session identifier. Completed runs immediately enter both Daily and All-time. At midnight IST the Daily board resets and the previous day's XIs become public.
- League opponents come from 166 team-seasons across 2008–2026. Everyone in the same Daily Draft gets the same schedule. Solo and Free Draft draw a fresh schedule each run. Three elite opponents are reserved in each league draw so both knockout opponents meet the 90/100 minimum.
- Each player has one role-specific rating for their IPL season, calculated from season performance (80%) and season impact (20%). Batters use batting, bowlers use bowling, all-rounders use both equally, and wicketkeepers use batting and keeping. A rating of 95 or higher requires both an earned score of at least 95 and at least 12 match appearances in that IPL season. The archive, draft, and results use the same ratings. The team rating out of 100 combines the captain-weighted XI rating (75%) with simulated match outcomes and run-rate margins (25%).
- Daily and All-time rankings sort by total wins, then team rating, then league net run rate to three decimal places. Equal results share a rank. Both boards include the browser's best position even outside the first 100 entries. The results screen shows the current run's positions. League standings sort by wins, then net run rate. The Previous format tab retains entries from the original five-match league.
- Results include a browser-generated PNG. Copy XI link creates an unranked Free Draft preview with the original batting order, captain, keeper and bowling rotation. The recipient explicitly loads the team. No name, session or ranked score is included in the link.

## Local PostgreSQL and Redis

Build with `npm run build`. Put `initdb`, `pg_ctl` and `redis-server` on PATH. You can also set `REDIS_SERVER` to an absolute executable path. Run these commands as a normal user.

| Command | Purpose |
| --- | --- |
| `npm run start:local` | Run a local production preview on 127.0.0.1:3000 with a persistent private PostgreSQL cluster under `.local/stack` and a temporary Redis server |
| `npm run test:scale` | Test migration, duplicate submissions, shared quotas and cache privacy across instances, then run the HTTP and 128-user suites |
| `npm run test:load -- 1000` | Run the smaller simultaneous submission test |
| `npm run test:load -- 10000` | Run the full local burst. Allow enough RAM, CPU, disk and open files for 10,000 connections |

The local launcher binds both services to loopback with generated passwords. The preview imports the existing version 5 SQLite database on first startup. Stop other writers during that initial import. Keep using `start:local` for the PostgreSQL preview. Plain `npm start` without service configuration still uses the independent SQLite development database. Ctrl+C stops the local services.

The tests start isolated databases, two standalone Node instances and a load generator on the same machine. They accept no remote target URL. Each simulated player signs in and opens a connection before a common submission barrier. The workload rotates captains across 64 legal XIs. The harness checks the player name, captain, innings and number of matches. It then reads every result through the other replica at a concurrency of 96 and compares SHA-256 digests, PostgreSQL totals, both top 100 boards and a personal ranking outside the top 100.

Reports under `reports/load-*.json` show latency in milliseconds. Peak outstanding counts sent requests still awaiting a complete response at the client. The generator waits up to 90 seconds to distinguish slow responses from failures and counts responses beyond the browser's 30-second submission deadline separately. This is a local API workload with no TLS, page rendering, CDN or mobile network. Measure those costs and sustained traffic on staging before choosing production capacity.

## Deployment

Next.js runs tournament simulations in a bounded Node.js worker pool. A worker reuses the opponent-only fixtures for one Daily Draft seed, then simulates each user fixture and playoffs separately. The web process limits concurrent read, simulate and commit work. PostgreSQL groups up to eight writes over five milliseconds. Conflicting submissions return the first committed result.

### Shared services

1. Provision a dedicated empty PostgreSQL database and a private Redis service. Use TLS for remote connections. Provide `CRICKET_DATABASE_URL` and `CRICKET_REDIS_URL` at runtime using the host's secret manager. Set a distinct `CRICKET_NAMESPACE` for each environment and use the same value on each replica.
2. From the checkout with development dependencies installed, run `npm run db:migrate` for an empty board. To move existing results, stop writers, take a consistent version 5 SQLite backup and **instead** run `npm run db:migrate -- --sqlite /path/to/backup.sqlite` against a fresh PostgreSQL database. The migration runs in a transaction, preserves the signing key and imports both formats. Repeat runs skip the data import. A different signing key causes the import to fail. Keep the backup private and verify row counts and session continuity before switching traffic.
3. Build with `npm ci` and `npm run build` on the target operating system and architecture. Copy all of `.next/standalone`, including the hidden `.next` directory, generated worker and IPL assets. Start each replica from that folder with the same configured services. The two-instance load test used these example values.

```sh
HOSTNAME=127.0.0.1 PORT=3000 CRICKET_ORIGIN=https://cricket.example \
  CRICKET_WORKERS=2 CRICKET_QUEUE_LIMIT=10000 CRICKET_RUNS_PER_MINUTE=12000 node server.js
```

Each Node process can open 12 PostgreSQL connections per pool. Size the pool budget across all replicas, including health probes. Daily and all-time indexes support ordered top 100 and individual ranks. Redis caches shared rows for up to ten seconds. Committed changes advance the cache generation. Ownership and personal ranks are applied after reading the common rows. Redis also enforces the shared minute budget and the 20-per-browser limit atomically. If Redis is down, new simulations fail closed and board reads fall back to PostgreSQL. Use a dedicated, monitored Redis instance with no eviction.

The default queue limit is 512, the default shared quota is 1,000 simulations per minute, and workers default to at most four per instance. The example limits support burst testing. Large queues increase wait times. Tune them against your latency target and monitor 429, 503 and database latency. The browser checks for an already saved Daily result after an interrupted response without automatically posting the team again.

### Single-instance development

With no service URLs, SQLite defaults to `.local/100xcricket.sqlite`. Set `CRICKET_DB_PATH` to change it. Keep the WAL files on the same private persistent disk. The SQLite simulation limiter is local to one process. Use the shared services for multiple instances. Once PostgreSQL is configured, the application never silently switches to SQLite.

### Public host checks

- Replace the example origin with your public HTTPS origin, including a nonstandard port if needed, without a path or trailing slash. Run the application behind an HTTPS reverse proxy. Preserve the public Host, overwrite forwarded headers, redirect HTTP to HTTPS and keep the internal port private. The game API permits plain HTTP only for localhost, loopback and private IPv4 previews. Use a trusted network for those previews.
- Run as a dedicated service user. Keep database backups private and test restoration before upgrades. The database holds the session signing key, so restrict backups to the service operator too.
- The game exchanges a previously saved browser's old cookie for a signed cookie once. Session cookies expire after one year. HTTPS uses a Secure, HTTP-only, host-only cookie with SameSite=Lax. Keep cookies out of proxy logs. The leaderboard stores hashed browser identifiers. See [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Set the readiness probe to `GET /api/health`. It checks the configured origin, leaderboard schema and signing key and returns 200 or 503 without creating a session. Check `GET /api/game?rankings=daily&preview=1` through the public host after rollout and confirm the challenge date and leaderboard.
- Bypass shared caches for HTML and `/api/game`. Each rendered page uses a new [script nonce](https://nextjs.org/docs/app/guides/content-security-policy). Fingerprinted files under `/_next/static` remain cacheable.
- The API checks browser origins and fetch metadata, limits submissions to 8 KiB of JSON and allows ten seconds to read the body. An existing Daily result can still be retrieved. Configure per-client traffic limits, request size limits and timeouts at the proxy and monitor 429 and 503 responses, latency and disk space.
- One entry per browser is a casual competition rule. Clearing cookies or changing browsers creates a new identity. Enforcing one entry per person would require an account system.

## Data

The development, build, check and unit-test commands generate `data/draft-pool.json` from `data/ipl.json` and bundle `generated/simulation.cjs` before running. This compact roster contains precomputed ratings and batting slots. Full phase-by-phase batting and bowling data stays on the server. After changing the IPL source or rating formula, restart the development server or rebuild.

Player profiles are derived from [Cricsheet's IPL match archive](https://cricsheet.org/downloads/), under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). Player IDs and aliases come from the [Cricsheet Register](https://cricsheet.org/register/). Role and overseas metadata come from [IPL Analytics' ESPNcricinfo player data](https://github.com/omjanamanchi/ipl-analytics/blob/main/data/player_meta_ipl.csv) and [official IPL player lists](https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced). Opponent XIs use a representative match roster and that team's season data. Historical opponent strength uses league win rate and playoff finish. The original license is in `data/CRICSHEET-LICENSE.txt`.

The IPL archive includes all 19 seasons from 2008 to 2026, 166 franchise-season records, and 1,243 Cricsheet match records. It includes finalists, seasonal leaders, league records, lineups, batting and bowling scorecards, and over-by-over totals. The rosters combine recorded match participants with named players from the published [CREX season squads](https://crex.com/series/indian-premier-league-2008-8B/team-squad). Players with no recorded match appearance appear as unrated squad members. Super Over statistics appear in their own scorecards and are excluded from season player totals.

To regenerate the bundled profiles and archive:

```sh
curl -fL https://cricsheet.org/downloads/ipl_json.zip -o /tmp/ipl_json.zip
python3 scripts/import_ipl.py /tmp/ipl_json.zip
python3 -B scripts/import_ipl_history.py /tmp/ipl_json.zip
```
