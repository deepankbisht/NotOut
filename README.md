# 100xCricket

Draft a playing XI from historical IPL rosters and take it through a six-team league and IPL-style playoffs. The results page shows match-by-match scorecards, individual performance points, and the league table.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run check` for TypeScript validation and `npm run build` for a production build. Run that build with `npm start`.

## Draft rules

- Twelve curated franchise-season squads span the 2018, 2019, and 2020 IPL seasons.
- Pick 11 distinct cricketers within 100 credits, with one designated wicketkeeper, at least five bowlers, and up to four overseas players. Arrange the batting order and name a captain for a 1.5× points multiplier.
- The Daily Draft uses a shared pool and allows one ranked run per browser session identifier. It resets at midnight IST. The All-Time board includes runs from closed days and reveals their lineups. Practice uses all squads and supports repeat runs.
- For ranked play, the simulator uses a fixed group of historical opponents. The leaderboard sorts by tournament finish and average performance points per match.

## Storage and data

Next.js runs the simulator on the server and stores ranked runs in SQLite. The database defaults to `.local/100xcricket.sqlite`. Set `CRICKET_DB_PATH` to place it on another writable persistent disk. Browser-session identification is anonymous and is stored in an HTTP-only cookie. This setup supports a single persistent application instance without an external database.

Player profiles are derived from [Cricsheet's IPL match archive](https://cricsheet.org/downloads/), under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). Role labels, overseas status, and the displayed roster subset are curated in the importer. The original license is in `data/CRICSHEET-LICENSE.txt`.

To regenerate the bundled profiles:

```sh
curl -fL https://cricsheet.org/downloads/ipl_json.zip -o /tmp/ipl_json.zip
python3 scripts/import_ipl.py /tmp/ipl_json.zip
```

## Stadium image

`public/stadium.jpg` was generated with built-in ImageGen and encoded as a local JPEG.

> Use case: photorealistic-natural. Asset type: 100xCricket game dashboard hero backdrop, wide landscape 1536x1024. Cinematic sports editorial photograph of night-time T20 cricket in a large Indian stadium. Right half composition: one anonymous helmeted batter in a dark teal green uniform, seen three-quarter from behind and from a low ground-level viewpoint, holding a realistic cricket bat down at their side, walking onto the pitch. Beautiful bright warm lime-white stadium floodlights in right upper quadrant, faint evening haze, crowd softly out of focus, vivid deep forest green and nearly-black shadows, subtle grain, sports campaign quality. Left 45 percent mostly empty and extremely dark forest green with soft atmosphere, ideal background for overlaid white text. Keep the player and lighting legible in a shallow panoramic website crop. Strictly no letters, numbers, logos, watermarks, sponsor marks, or recognizable players.
