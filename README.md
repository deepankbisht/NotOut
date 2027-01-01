# NotOut

Roll historical IPL squads, draft a playing XI, and face 14 randomly drawn historical opponents. Eight wins earn a semifinal spot, followed by a final if you win your semifinal. Both knockout opponents come from the 90+/100 strength pool.

## Run locally

Use the patched Node.js 24 LTS runtime in `.nvmrc` or a later 24.x patch. The minimum versions track the [December 2026 Node.js security releases](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases). With nvm, run `nvm install` and `nvm use` from the checkout.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run check` for TypeScript validation and `npm run build` for a production build. Run that build with `npm start`.

## Verify a change

The [NotOut production check](reports/notout-production-check.md) records the checks performed, capacity measurements and remaining public launch requirements.

```sh
npx playwright install chromium webkit firefox
npm audit --audit-level=high
npm audit signatures
npm run check
npm test
```

`npm run test:unit` checks the draft rules, season ratings, archive totals, simulation figures, playback, and request parsing. The integration suite checks the production API, saved runs, and concurrent retries. Chromium covers all three draft modes, mobile navigation, ranking tabs, a complete Ultra fast tournament, both teams’ scorecards and replay. The load suite simulates 128 independent daily sessions and checks that each browser gets its own result, including a rank outside the first 100 entries.

To run one application suite, use `npm run test:app -- --project=integration` or substitute `e2e`, `android`, `iphone`, `laptop`, or `load`. The application suites start a production build on `127.0.0.1:3210` with a disposable SQLite database. Device tests use Chromium with Pixel touch settings, WebKit with iPhone touch settings and desktop Firefox. Each device runs in dark and light mode. Append `-pavilion` to a device project name to run that theme alone, for example `--project=iphone-pavilion`. Check a real phone on staging as well, particularly file downloads, clipboard permissions and keyboard interactions.

Run `npm run test:app -- --config=playwright.matrix.config.ts --workers=3` to repeat the draft, tournament, recovery, rankings, archive and accessibility tests in both themes on the phone profiles and on desktop Firefox and Chromium. This longer suite starts the site with a disposable database at `127.0.0.1:3220`.

Run `npm run test:seasons` to play every Season XI pairing and a full year of simulated Daily Drafts. It checks both teams’ scorecards, Super Overs, Ultra fast playback, qualification and playoff strength without saving any results.

The Chromium suite includes automated axe accessibility checks on navigation, drafting, live play and results. Manually check focus order, zoom and screen readers before a public release.

`npm run test:release` copies the standalone build to a separate directory, checks its assets and historical scorecards, submits a Daily Draft and verifies that it survives a server restart. It checks cookies and search metadata with a configured HTTPS origin over internal HTTP. Missing simulation code and unavailable storage are tested only in this disposable copy. It requires an existing build and runs automatically as part of `npm test`.

## Draft rules

- Draft from all 166 franchise-season squads across the 2008–2026 IPL seasons.
- Each draft starts with a flexible role mix. Set formation chooses exact counts for BAT, WK, AR and BOWL. The picker protects existing picks and checks all remaining positions, bowlers and rolls. Squad rolls and Quick fill respect the chosen mix. The API verifies submitted counts. The rules for old XIs and flexible drafts are unchanged.
- Pick 11 distinct cricketers with one designated wicketkeeper, at least five bowling options, and up to four overseas players. Bowlers, all-rounders, and batters count as bowling options when they delivered at least 12 legal balls in the selected IPL season. Arrange the batting order and name a captain, whose rating carries 1.5× weight in the team rating.
- Fill the top order (1–3), middle order (4–7), and lower order (8–11). Pick a player and select a highlighted slot on the pitch or in the batting order. Players who opened for that franchise that season can bat at either No. 1 or No. 2. Nos. 3–7 require a regular-innings appearance at that exact position for the franchise and season. Nos. 8–11 accept any bowler or all-rounder with a match appearance, even without a batting innings. These four slots are independent of the five bowling options required across the XI. Drag or select two slots to move or swap players.
- Set the bowling order separately. The first five eligible players form the rotation. Balanced, Powerplay and Death overs change the opening pair's share of overs before and after the middle phase. Each bowler has four scheduled overs. The live score identifies the active bowler.
- The [public game review](reports/competitor-review.md) records the design choices and routes checked. Each archive year has a suggested Season XI using only that year's squads. Select Face the XI to roll your side against that season.
- For live play, open Multiplayer (`/multiplayer`) in two or more independent browser sessions. Share the room code or invite URL. The host starts after all human teams are ready. Play a two-person IPL Final or a 4, 8 or 16-team Full Cup with CPU teams filling the remaining slots. The 20, 30 or 45-second clock is advisory. A pick locks every season of that cricketer in the room. Each captain confirms a legal XI before the server simulates the bracket. Refresh the same link with the same cookie to rejoin.
- Multiplayer uses the same browser identity as the rest of the site. Rooms are unranked and expire four hours after creation. SQLite stores local snapshots and removes expired ones on room access. PostgreSQL deployments use shared Redis with an absolute expiry. Clearing that cache ends active rooms. Both stores compare snapshots before writing. The web service handles `/api/rooms`, including behind the provided Nginx proxy. The client checks for a new revision every 1.4 seconds while visible.
- In Multiplayer and Challenge a friend, every pick starts with a random franchise and year. Each player has three changes across the entire XI. Change team keeps the year. Change year keeps the franchise. Each option draws randomly from playable alternatives, without repeating a squad on the same turn. Unavailable options cost nothing.
- Start a friend challenge at `/free?invite=1`. Both sides use private, four-hour drafts managed by the room server. Each invitation shares only the completed XI and tactics. The recipient can scout the opponent, then rolls their own XI. The match service checks the recipient’s picks against the completed draft for that browser. Opponent links are editable snapshots and do not authenticate a sender. Season XI and public ranking challenges follow the same flow. Friendlies are unranked and do not use a Daily entry.
- In Solo, Daily and Free Draft, roll a franchise-season roster and take exactly one player. You can re-roll up to three times. Rolls and re-rolls automatically skip squads without a legal placement that leaves a way to finish the XI. Skips cost no extra re-rolls. If no alternative fits, the current squad stays available and Re-roll is disabled. Once you place a player, the pick is final unless you restart the XI. Solo also has a Blind draft that hides ratings and statistics. Free Draft also offers Quick fill, which automatically picks one eligible player from each remaining roll, starting with any revealed squad. Solo and Free draws are signed on the server and bound to the issuing browser and mode. The server checks the draw and player for each submitted pick. Refreshing clears unfinished picks.
- Only ranked Daily results can be named. New entries appear as Anonymous. After the tournament, a top 100 rank on either board opens an optional naming prompt. The owner can publish one name or choose Stay anonymous before the next IST reset. The server checks ownership, rank and whether the choice is still open in a single update. Match scores and ranks are unchanged. Unranked games use “Your XI” and live rooms use player numbers.
- The Daily Draft uses the same squad order for everyone and allows one ranked run per browser session identifier. Completed runs immediately enter both Daily and All-time. At midnight IST the Daily board resets and the previous day's XIs become public.
- League opponents come from 166 team-seasons across 2008–2026. Everyone in the same Daily Draft gets the same schedule. Solo and Free Draft draw a fresh schedule each run. Three elite opponents are reserved in each league draw so both knockout opponents meet the 90/100 minimum.
- Tied league and knockout games go to a Super Over. The chase team opens, the sides alternate on repeats, dismissed batters cannot return and the first two bowlers alternate. The game caps the tie-break at three rounds. A remaining league tie counts as no win for either side. A knockout goes to the higher league seed. See Appendix F and section 16.12 of the [IPL playing conditions](https://documents.iplt20.com/bcci/documents/1742707993986_Match_Playing_Conditions.pdf#page=116). The three-round cap and eight-win playoff threshold are simulator rules.
- The archive, draft and new results use the same [season ratings](#player-ratings). The team rating out of 100 combines the captain-weighted XI rating (75%) with simulated match outcomes and run-rate margins (25%).
- Daily and All-time rankings sort by total wins, then team rating, then league net run rate to three decimal places. Equal results share a rank. Both boards include the browser's best position even outside the first 100 entries. The results screen shows the current run's positions. League standings sort by wins, then net run rate. The Previous format tab retains entries from the original five-match league.
- Results include a browser-generated PNG. Copy XI link creates an unranked Free Draft preview with the original batting order, captain, keeper and bowling rotation. The recipient can only face the shared XI as an opponent. No name, session or ranked score is included in the link.

## Player ratings

The [season model](lib/season-rating.ts) scores each player using only that IPL season. Overall is 80% performance and 20% impact, rounded to the nearest point. David Warner's 516 runs in 14 matches for Delhi in 2023 give him 88 for performance and 80 for impact, which rounds to 86 overall.

- **Performance** rewards both the season total and output per match. The model uses 600 runs or 24 wickets in 15 matches as reference levels. Batters also earn credit for scoring rate and protecting their wicket. Bowlers earn credit for runs saved. The model compares legal deliveries with the same phase of that IPL season.
- **Impact** combines output per match with contributions above or below the phase average. Powerplay and death overs carry extra weight. A single big innings or spell has less influence when the player has only a few appearances.
- **All-rounders** start with their stronger discipline for each component and can close up to half the gap to 99 with their second skill. **Wicketkeepers** start with batting and can close up to a quarter of that gap with catches and stumpings.
- **Appearance limits** cap the earned score at 79 for 1–2 matches, 84 for 3–4, 89 for 5–6, 94 for 7–11 and 99 for 12 or more. Players with zero appearances stay unrated. Saved scorecards retain the ratings recorded when the tournament was played.

## Draft filters and scorecards

- Filter the rolled squad by role or batting slot. The available count follows those filters. Archive and shared links cannot select your squad or load your playing XI.
- Return to the draft room in the same tab to resume the last match in each mode. Playback keeps the current delivery, speed, pause state and automatic mode in memory. Refreshing clears that progress. A submitted Daily scorecard remains available through Daily Draft until the reset.
- In the archive, filter a season by team, opponent and stage. A squad page fixes the team. The URL keeps the chosen filters, so you can bookmark a matchup or return to it from a scorecard.
- The live panel shows the last six deliveries, including wides, and calculates current and required rates using legal balls. The comparison chart pairs each line with [text scores](https://www.w3.org/WAI/tutorials/images/complex/) for the selected over. Move the slider with touch or arrow keys. A short innings ends at its actual ball count.
- Use Match by match to inspect or download the current scorecard as plain text. It includes both teams and any Super Overs. Earlier matches keep their result only. Older saves may lack opponent figures or delivery details.
- Open Tournament stats to see the drafted XI’s regulation batting, bowling and fielding across completed league and playoff games. Batting averages use dismissals, an asterisk means not out, and best bowling sorts by wickets then fewest runs conceded. Super Overs do not contribute to these totals or NRR. Historical ratings remain the same.
- My teams only filters the entries on the current board, including the personal best appended outside the top 100. The filter and search clear when the draw changes.

## Local PostgreSQL and Redis

Build with `npm run build`. Put `initdb`, `pg_ctl` and `redis-server` on PATH. The scale test also needs matching `pg_dump` and `pg_restore` clients. You can set `REDIS_SERVER` to an absolute executable path. Run these commands as a normal user.

| Command | Purpose |
| --- | --- |
| `npm run start:local` | Run a local production preview on 127.0.0.1:3000 with a persistent private PostgreSQL cluster under `.local/stack` and a temporary Redis server |
| `npm run start:wifi` | Run the same preview on localhost and share it with devices on the Wi-Fi subnet |
| `npm run test:scale` | Test migration, duplicate submissions, shared quotas and cache privacy across instances, restore a fresh backup into a second test database, then run the HTTP and 128-user suites |
| `CRICKET_TEST_OPS=1 npm run test:scale` | Also exercise the Nginx HTTPS configuration and an encrypted backup and restore. Requires nginx, openssl, psql, age and age-keygen. Stop previews on ports 3000, 3101 and 3102 first. |
| `npm run test:load -- 1000` | Run the smaller simultaneous submission test |
| `npm run test:load -- 10000` | Run the full local burst. Allow enough RAM, CPU, disk and open files for 10,000 connections |
| `CRICKET_DISTINCT_TEAMS=1 npm run test:load -- 10000` | Prepare a different legal XI for every simulated user before timing the burst |

For Wi-Fi play, stop any existing preview and run `npm run start:wifi`. Choose **Share Wi-Fi link** beside Play on the homepage. Scan the QR code or use the numeric HTTP link printed by the launcher. The browser generates the code locally and checks the address when the tab regains focus and every 30 seconds while the code is visible. Players can open that address on the same trusted network. Challenges and XI links use that address even when created on localhost. If automatic copying is unavailable, select the displayed text. All gameplay stays on your local network.

The launcher detects the macOS Wi-Fi interface and also prints the Mac’s Bonjour name when available. Some browsers cannot resolve `.local` names. Keep using the same link for a Daily run because each hostname has its own browser session. A browser must already be allowed to reach the local network over HTTP. The game cannot grant browser or device permissions.

On other systems set `CRICKET_WIFI_INTERFACE` to the Wi-Fi interface name (for example, `wlan0`). Wi-Fi sharing is restricted to the selected private IPv4 subnet and, for Bonjour, link-local IPv6 on that adapter. Keep the host awake. The preview checks for address changes every five seconds. If the address changes on the same subnet, use **Share Wi-Fi link** on localhost to send the new address. Old numeric links expire. Sharing pauses off that subnet. Restart the preview to share on a different trusted network. Guest networks with device isolation can block connections between devices.

If a device times out, run `CRICKET_WIFI_FALLBACK=1 CRICKET_WIFI_DEBUG=1 npm run start:wifi` to also serve the game on the numeric Wi-Fi address at port 8080. The terminal reports incoming connections and subnet rejections without logging the device address or requests. Open `/api/health` on the affected device to check if it can reach the game.

The local launcher binds PostgreSQL and Redis to loopback with generated passwords. The preview imports the existing version 5 SQLite database on first startup. Stop other writers during that initial import. Plain `npm start` without service configuration still uses the independent SQLite development database. Ctrl+C stops the local services and Wi-Fi sharing.

The load tests start isolated databases, two standalone Node instances and a load generator on the same machine. They accept no remote target URL. The test starts the two packaged production game services on 127.0.0.1 ports 3101 and 3102 with the restricted database role. It checks each listener's effective capacity against the shipped profile, requires host-only secure session cookies, and fails on missing concurrency, errors, deadline misses or missing results. Keep those ports free. Each simulated player signs in and opens a connection before a common submission barrier. The default workload rotates captains across 64 legal XIs. The harness checks the player name, captain, innings and number of matches. It then reads every result through the other replica at a concurrency of 96 and compares SHA-256 digests, PostgreSQL totals, both top 100 boards and a personal ranking outside the top 100.

Reports under `reports/load-*.json` show latency in milliseconds. Peak outstanding counts sent requests still awaiting a complete response at the client. The generator asks for Zstandard, checks each decoded scorecard on two verifier threads and counts that processing time toward the submission latency. It waits up to 90 seconds to distinguish slow responses from failures and counts responses beyond the browser's 30-second submission deadline separately. This is a local API workload with no TLS, page rendering, CDN or mobile network. Measure those costs and sustained traffic on staging before choosing production capacity.

See the [Daily Draft performance report](reports/daily-draft-performance.md) for timings and browser deadline misses across repeated 10,000-player bursts.

## Player support

The [in-game form](app/about/report-form.tsx) is available from Rankings → Report a name or request removal. On the computer running `npm run start:local` or `npm run start:wifi`, use `npm run inbox -- --local list`. See the [operator instructions](ops/README.md#private-inbox) for review, removal and setup on other databases.

## Deployment

The [deployment guide](ops/README.md) covers a Linux host with Nginx, a Next.js web process and two loopback game processes. It includes monitoring, encrypted backups, restore and rollback instructions. The private preview still runs entirely through Next.js.

Both paths run the same game handlers and bounded Node.js worker pool. A worker reuses opponent-only fixtures for one Daily Draft seed and simulates each user fixture and playoffs separately. Each replica limits concurrent read, simulate and commit work. Overlapping Daily requests for one browser and challenge on the same replica share one pending job. Each caller receives its own HTTP response. The application groups up to 32 PostgreSQL writes or flushes after 12 milliseconds. Conflicting submissions across replicas return the first committed result.

### Shared services

1. Provision a dedicated empty PostgreSQL database and a private Redis service. Use TLS for remote connections. Provide `CRICKET_DATABASE_URL` and `CRICKET_REDIS_URL` at runtime using the host's secret manager. Set a distinct `CRICKET_NAMESPACE` for each environment and use the same value on each replica.
2. From the checkout with development dependencies installed, run `npm run db:migrate` for an empty board. To move existing results, stop writers, take a consistent version 5 SQLite backup and **instead** run `npm run db:migrate -- --sqlite /path/to/backup.sqlite` against a fresh PostgreSQL database. The migration runs in a transaction, preserves the signing key and imports both formats. Repeat runs skip the data import. A different signing key causes the import to fail. Keep the backup private and verify row counts and session continuity before switching traffic.
3. Build with `npm ci` and `npm run build` on the target operating system and architecture. Copy all of `.next/standalone`, including the hidden `.next` directory, generated worker and IPL assets. Start each replica from that folder with the same configured services. Start with the default queue and quota.

```sh
# Run one command per service with the same validated runtime configuration.
node ops/start.mjs 3000
node ops/start.mjs 3101
node ops/start.mjs 3102
```

Each Node process can open 12 PostgreSQL connections per pool. Size the pool budget across all replicas, including health probes. Daily and all-time indexes support ordered top 100 and individual ranks. Redis caches shared rows for up to ten seconds. Committed changes advance the cache generation. Ownership and personal ranks are applied after reading the common rows. Redis also enforces the shared minute budget and the 20-per-browser limit atomically. If Redis is down, new simulations fail closed and board reads fall back to PostgreSQL. Use a dedicated, monitored Redis instance with no eviction.

The production launcher uses [the release profile](ops/capacity.mjs) with two workers and a bounded 6,000-job queue per game service. Redis allows 12,000 simulations per minute across both processes and 20 per browser. Other launchers retain smaller default limits. Remove any legacy capacity overrides from app.env before deployment. To change production capacity, edit the profile, build and repeat the tests. Large queues increase wait times. Monitor 429, 503 and database latency. After a connection interruption, ambiguous server failure or the 30-second submission deadline, the browser can check for an already saved Daily result for up to 16 more seconds. It retries reads only and stops when the challenge changes.

### Compact PostgreSQL writes

Set `CRICKET_COMPACT_RUNS=1` to compress new Daily scorecards in the simulation worker before sending them to PostgreSQL. The result column accepts plain JSON, legacy gzip (`gzip1:`) or checksummed Zstandard (`zstd2:` with a reader for `zstd1:`) encoded as base64. The worker compresses the Daily response once. The dedicated game API can send those bytes directly to clients that accept Zstandard. The Next.js route returns JSON and lets the framework handle HTTP compression. SQLite still uses JSON. Runs larger than 1 MiB stay plain. The database schema, existing rows and public XI fields are unchanged. The server uses [asynchronous decompression with a size limit](https://nodejs.org/api/zlib.html#zlibgunzipbuffer-options-callback) when reading packed rows.

Deploy the new reader on **every replica** before enabling Zstandard writes. For an existing release first stage the reader with the previous writer or stop all previous services during the upgrade. Old binaries cannot read packed rows, so keep a compatible reader for rollback. The production launcher and production load test use compact writes. The local preview defaults to plain writes.

### Single-instance development

With no service URLs, new installations use `.local/notout.sqlite`. If only the older SQLite database exists, NotOut continues to use it in place. Set `CRICKET_DB_PATH` to change it. Keep the WAL files on the same private persistent disk. The SQLite simulation limiter is local to one process. Use the shared services for multiple instances. Once PostgreSQL is configured, the application never silently switches to SQLite.

### Public host checks

- Replace the example origin with your public HTTPS origin, including a nonstandard port if needed, without a path or trailing slash. Run the application behind an HTTPS reverse proxy. Preserve the public Host, overwrite forwarded headers, redirect HTTP to HTTPS and keep the internal port private. The game API permits plain HTTP for localhost, loopback and private IPv4 previews. Wi-Fi mode also accepts the exact Bonjour name and port printed by the launcher. Use a trusted network for those previews.
- Run as a dedicated service user. Keep database backups private and test restoration before upgrades. The database holds the session signing key, so restrict backups to the service operator too.
- The game exchanges a previously saved browser's old cookie for a signed cookie once. Session cookies expire after one year. HTTPS uses a Secure, HTTP-only, host-only cookie with SameSite=Lax. Keep cookies out of proxy logs. The leaderboard stores hashed browser identifiers. See [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
- Use `GET /api/live` for process liveness. Use `GET /api/health` to route traffic only to ready instances. It checks configured origin and simulation settings, a readable nonempty worker file, leaderboard access and configured Redis. Both endpoints avoid creating a session. Check `GET /api/game?rankings=daily&preview=1` through the public host after rollout and confirm the challenge date and leaderboard.
- Set `CRICKET_ORIGIN` for the public game API, canonical URLs and sitemap. Previews disable indexing. Shared XIs, challenges, results and APIs carry noindex headers. Treat shared links as visible to anyone who receives them. See [/about](http://localhost:3000/about) for data sources and browser storage.
- Bypass shared caches for HTML, `/api/game` and `/api/rooms`. Each rendered page uses a new [script nonce](https://nextjs.org/docs/app/guides/content-security-policy). Fingerprinted files under `/_next/static` remain cacheable.
- The API checks browser origins and fetch metadata, limits submissions to 8 KiB of JSON and allows ten seconds to read the body. An existing Daily result can still be retrieved. Configure per-client traffic limits, request size limits and timeouts at the proxy and monitor 429 and 503 responses, latency and disk space.
- One entry per browser is a casual competition rule. Clearing cookies or changing browsers creates a new identity. Enforcing one entry per person would require an account system.

## Data

The development, build, check and unit-test commands generate `data/draft-pool.json` from `data/ipl.json` and bundle `generated/simulation.cjs` before running. This compact roster contains precomputed ratings and batting slots. Full phase-by-phase batting and bowling data stays on the server. After changing the IPL source or rating formula, restart the development server or rebuild.

Player profiles are derived from [Cricsheet's IPL match archive](https://cricsheet.org/downloads/), under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). Player IDs and aliases come from the [Cricsheet Register](https://cricsheet.org/register/). Role and overseas metadata come from [IPL Analytics' ESPNcricinfo player data](https://github.com/omjanamanchi/ipl-analytics/blob/main/data/player_meta_ipl.csv) and [official IPL player lists](https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced). Opponent XIs use a representative match roster and that team's season data. Historical opponent strength uses league win rate and playoff finish. The original license is in `data/CRICSHEET-LICENSE.txt`.

The IPL archive includes all 19 seasons from 2008 to 2026, 166 franchise-season records, and 1,243 Cricsheet match records. It includes finalists, seasonal leaders, league records, lineups, batting and bowling scorecards, and over-by-over totals. The rosters combine recorded match participants with named players from the published [CREX season squads](https://crex.com/series/indian-premier-league-2008-8B/team-squad). Players with no recorded match appearance appear as unrated squad members. Super Over statistics appear in their own scorecards and are excluded from season player totals.

The shared Solo and Multiplayer engine uses `data/ipl-match-context.json` on the server. It covers 1,243 matches, 37 grounds and 39,037 season-specific batter–bowler pairings from the same Cricsheet archive. Each meeting needs three legal balls across the season. The simulator uses only the two cards’ seasons and counts a shared year once. Missing evidence has no effect and short records get less weight.

On each legal ball the bowler’s phase profile carries 58% of the blend at a rating gap of 0 or 1, with a small additional tilt toward dots and wickets. The standard weight is 47% for gaps of two or more and for missing ratings. These are profile weights, not win probabilities. Partnerships, recent scoring, wickets and chase pressure adjust the distribution before a seeded draw. The game also simulates form from season consistency, pitch from ground scoring patterns, a fair toss, the decision to field from local history, and dew during the chase. The captain’s impact and match count stand in for leadership. For historical opponents without a named captain, the engine takes the strongest proxy in the XI. The model uses no recorded weather or captaincy scores. Existing saved results replay their original deliveries.

Regenerate the bundled profiles, archive and simulation data together with these commands.

```sh
curl -fL https://cricsheet.org/downloads/ipl_json.zip -o /tmp/ipl_json.zip
python3 scripts/import_ipl.py /tmp/ipl_json.zip
python3 -B scripts/import_ipl_history.py /tmp/ipl_json.zip
python3 -B scripts/import_match_context.py /tmp/ipl_json.zip
```
