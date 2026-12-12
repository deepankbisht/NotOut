# 100xCricket

Roll historical IPL squads, draft a playing XI, and play 14 league matches. Eight wins earn a semifinal spot, followed by a final if you win your semifinal. Reveal each match yourself or watch automatic playback.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run check` for TypeScript validation and `npm run build` for a production build. Run that build with `npm start`.

## Draft rules

- Twelve curated franchise-season squads span the 2018, 2019, and 2020 IPL seasons.
- Pick 11 distinct cricketers within 100 credits, with one designated wicketkeeper, at least five bowlers, and up to four overseas players. Arrange the batting order and name a captain, whose rating carries 1.5× weight in the team rating.
- In Solo and Daily Draft, roll a franchise-season roster and take exactly one player. You have three re-rolls and can undo your latest pick. Free Draft lets you browse any available squad directly.
- The Daily Draft uses the same roll sequence for everyone and allows one ranked run per browser session identifier. It resets at midnight IST. The All-Time board includes runs from closed days and reveals their lineups.
- Ratings out of 99 combine performance (50%), contextual impact (35%), and workload and pressure importance (15%). Player cards use franchise-season data. Match scorecards use simulated events. The team rating out of 100 combines player contributions with match outcomes and run-rate performance.
- Daily and All-Time rankings sort by total wins, then team rating. League standings sort by wins, then net run rate. The Previous Format tab retains entries from the original five-match league.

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
