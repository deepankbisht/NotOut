# 100xCricket

Roll historical IPL squads, draft a playing XI, and face 14 randomly drawn historical opponents. Eight wins earn a semifinal spot, followed by a final if you win your semifinal. Both knockout opponents come from the 90+/100 strength pool.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run check` for TypeScript validation and `npm run build` for a production build. Run that build with `npm start`.

## Verify a change

```sh
npx playwright install chromium
npm run check
npm test
```

`npm run test:unit` checks the draft rules, season ratings, archive totals, simulation figures, playback, and request parsing. The integration suite checks the production API, saved runs, and concurrent retries. Chromium covers all three draft modes, mobile navigation, ranking tabs, a complete Ultra fast tournament, both teams’ scorecards and replay. The load suite simulates 128 independent daily sessions and checks that each browser gets its own result, including a rank outside the first 100 entries.

To run one application suite, use `npm run test:app -- --project=integration`, `--project=e2e`, or `--project=load`. The application suites start a production build on `127.0.0.1:3210` with a disposable SQLite database.

## Draft rules

- Draft from all 166 franchise-season squads across the 2008–2026 IPL seasons.
- Pick 11 distinct cricketers with one designated wicketkeeper, at least five bowling options, and up to four overseas players. Bowlers, all-rounders, and batters count as bowling options when they delivered at least 12 legal balls in the selected IPL season. Arrange the batting order and name a captain, whose rating carries 1.5× weight in the team rating.
- Fill the top order (1–3), middle order (4–7), and lower order (8–11). Pick a player and select a highlighted slot on the pitch or in the batting order. Each player can only bat at a position they occupied in a regular innings for that franchise and season. Drag or select two slots to move or swap players.
- Set the bowling order separately. The first five eligible players form the match rotation, with the first two opening and returning late.
- In Solo and Daily Draft, roll a franchise-season roster and take exactly one player. You have three re-rolls and can undo your latest pick. Free Draft lets you browse any available squad directly.
- The Daily Draft uses the same roll sequence for everyone and allows one ranked run per browser session identifier. It resets at midnight IST. The All-Time board includes runs from closed days and reveals their lineups.
- League opponents come from 166 team-seasons across 2008–2026. Everyone in the same Daily Draft gets the same schedule. Solo and Free Draft draw a fresh schedule each run. Three elite opponents are reserved in each league draw so both knockout opponents meet the 90/100 minimum.
- Each player has one role-specific rating for their IPL season, calculated from season performance (80%) and season impact (20%). Batters use batting, bowlers use bowling, all-rounders use both equally, and wicketkeepers use batting and keeping. A rating of 95 or higher requires both an earned score of at least 95 and at least 12 match appearances in that IPL season. The archive, draft, and results use the same ratings. The team rating out of 100 combines the captain-weighted XI rating (75%) with simulated match outcomes and run-rate margins (25%).
- Daily and All-Time rankings sort by total wins, then team rating. The Daily board includes your team's rank even if it falls outside the top 100. League standings sort by wins, then net run rate. The Previous Format tab retains entries from the original five-match league.

## Storage and data

Next.js runs the simulator on the server and stores ranked runs in SQLite. The database defaults to `.local/100xcricket.sqlite`. Set `CRICKET_DB_PATH` to place it on another writable persistent disk. Browser-session identification is anonymous and is stored in an HTTP-only cookie. This setup supports a single persistent application instance without an external database.

Player profiles are derived from [Cricsheet's IPL match archive](https://cricsheet.org/downloads/), under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). Player IDs and aliases come from the [Cricsheet Register](https://cricsheet.org/register/). Role and overseas metadata come from [IPL Analytics' ESPNcricinfo player data](https://github.com/omjanamanchi/ipl-analytics/blob/main/data/player_meta_ipl.csv) and [official IPL player lists](https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced). Opponent XIs use a representative match roster and that team's season data. Historical opponent strength uses league win rate and playoff finish. The original license is in `data/CRICSHEET-LICENSE.txt`.

The IPL archive includes all 19 seasons from 2008 to 2026, 166 franchise-season records, and 1,243 Cricsheet match records. It includes finalists, seasonal leaders, league records, lineups, batting and bowling scorecards, and over-by-over totals. The rosters combine recorded match participants with named players from the published [CREX season squads](https://crex.com/series/indian-premier-league-2008-8B/team-squad). Players with no recorded match appearance appear as unrated squad members. Super Over statistics appear in their own scorecards and are excluded from season player totals.

To regenerate the bundled profiles and archive:

```sh
curl -fL https://cricsheet.org/downloads/ipl_json.zip -o /tmp/ipl_json.zip
python3 scripts/import_ipl.py /tmp/ipl_json.zip
python3 -B scripts/import_ipl_history.py /tmp/ipl_json.zip
```
