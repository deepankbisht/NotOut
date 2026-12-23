# NotOut launch review

24 December 2026 IST · Local working tree based on `5f5fb24` · Node 24.24.0 · Next.js 16.5.3

**Recommendation — proceed with a small private beta. Hold the public launch.** The game passed the local gameplay checks. At the deployment defaults, 9,000 of 10,000 simultaneous Daily submissions received a busy or rate-limit response. The public host, physical devices and operational response have yet to be verified.

## Scope and reproducibility

A temporary clean copy included the local NotOut changes plus the two new modules `lib/brand.ts` and `lib/local-database.mjs`. Both are untracked in the working tree. The checked-out `main` commit still has the earlier branding. The test copy excluded personal files, private instructions and the existing local database. The current Wi-Fi preview remained running. All synthetic ranked entries went to disposable databases.

The checks used a fresh offline install from the npm lockfile, `npm run check`, `npm run test:unit`, `npm run build`, `playwright test --workers=2`, `npm run test:release` and the scale harness with `CRICKET_TEST_OPS=1`. npm reported zero known dependency vulnerabilities, 165 verified registry signatures and 117 verified attestations. This is a dependency check and functional review. Independent security assurance remains outside the scope of this run.

## Gameplay and operations

| Area | Observed result |
| --- | --- |
| Build and rules | TypeScript, production packaging and 63 unit tests passed, including season eligibility and ratings, competition rules, replay, old saves, midnight rollover and duplicate requests. |
| Browser and API suite | All 100 Playwright checks passed. The device projects covered Chromium in Pixel 7 emulation, WebKit in iPhone 13 emulation and desktop Firefox in both themes. Other scenarios ran in Chromium or directly over HTTP. |
| Drafting | Solo, Blind, Free and Daily, re-roll, undo, legal batting slots, custom role counts, overseas and bowling limits, keeper and captain selection, Quick fill, swaps and bowling rotation were exercised. |
| Tournament | Checked a full Ultra fast run, pause and resume, current match scores, both innings, previous result summaries, replay, downloads and personal ranks. An extra pass exercised all four speeds, score skipping, the over slider, player ratings, fielding and league standings in both layouts and themes. |
| Sharing and rankings | Checked shared XIs, head-to-head games, Wi-Fi QR updates, clipboard fallback, invalid links, Daily, All-time, Previous format, hidden open-day XIs, personal rank below the top 100, retry and reload recovery. |
| Archive | The detached release returned expected content for all 1,437 route checks, comprising nine main pages, 19 seasons, 166 squads and 1,243 match scorecards. The extra browser pass opened all 19 finals in each theme and each phone and laptop layout. |
| Storage | Migration, duplicate writes across replicas, cache privacy, shared quotas, encrypted backup and restore, and restart recovery passed. All 16 integration and load tests passed with the restricted PostgreSQL role. The 128-session test retrieved every separate result on SQLite and PostgreSQL. |
| Local HTTPS | Nginx redirects, host and origin checks, body and rate limits, cookie flags, private metrics and support configuration passed. Additional Chromium, WebKit and Firefox runs locked a Daily XI through the test proxy, checked both boards and recovered the scorecard after reload. The extra browser contexts accepted a temporary certificate. The separate HTTP test explicitly trusted the test CA. |
| Accessibility and controls | Selected axe checks passed. A separate scan covered phone and laptop views in both themes. The captain badge extends beyond its number circle by design and stayed inside the field in the two tested layouts. All three browsers also passed the homepage game selection and theme persistence checks on localhost. |

**Additional checks.** One supplemental selector initially waited on a hidden table. The main scorecard and the expandable Super Over use the same table classes. On rerun, all four main innings tables were visible and the download completed across all four theme and device profiles. A separate test using a deterministic simulator fixture checked that expanding the Super Over showed eight tables in total and collapsing it returned to four. The download included the tie-break. The additional HTTPS test also distinguished older, revealed XIs from the new, hidden Daily entries on the combined board.

## Issue reproduced at the proxy

The included Nginx configuration returns an HTML response when a client hits its request limit. In a separate Free Draft I replayed that HTTP 429 response once on submission. The player saw “Connection interrupted. Your picks are safe. Try again.” The XI stayed intact and the subsequent submission succeeded.

The [browser request helper](../app/game-request.ts) assumes every response can be parsed as JSON. Handle HTTP 429 before parsing the response, give a clear wait message and respect a retry interval if provided. Verify the same behavior for Daily Draft without submitting a second XI. This issue applies to the proxy-generated HTML response. The game service has its own JSON limit responses.

## Simultaneous Daily submissions

| Settings | Requests | Distinct XIs | Saved and verified | HTTP 503 | HTTP 429 | p95 submit | Slowest submit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Deployment defaults | 1,000 | 64 | 1,000 | 0 | 0 | 1.295 s | 1.328 s |
| Deployment defaults | 10,000 | 64 | 1,000 | 8,832 | 168 | 4.382 s | 4.434 s |
| Benchmark | 10,000 | 64 | 10,000 | 0 | 0 | 26.187 s | 26.944 s |
| Benchmark | 10,000 | 10,000 | 10,000 | 0 | 0 | 28.513 s | 29.124 s |

**Why the numbers differ.** The [deployment template](../ops/app.env.example) sets the shared minute quota to 1,000 and the queue limit to 512 per game process. The [load harness](../scripts/stack-settings.mjs) raises those to 12,000 and 10,000 respectively. For the defaults comparison I used a temporary copy of the harness with only the two capacity limits set back to the template values and the ordinary rotation of 64 XIs. These are launch capacity decisions. A 503 meant that work could not be accepted at that moment. A 429 indicated rate limiting. The latency columns count successful requests only.

The generator, two Node game processes with two workers each, PostgreSQL and Redis shared one 8-core Mac with 8 GiB of memory. The generator signed players in, warmed one connection per player, then released all submissions together. Every saved result was read through the other process and compared with the original. It also checked Daily and All-time counts and visibility. The large burst bypassed the web renderer and HTTPS proxy. The [30-second browser deadline](../app/game-request.ts) left only 876 ms beyond the slowest submission in the distinct-XI run. Sustained load, network delays and simultaneous page requests still need measurement on the intended host.

One preliminary 64-XI benchmark attempt ran out of local client sockets during sign-in (`EADDRNOTAVAIL`). Only 6,548 sessions reached the submission barrier, so it is excluded from the table. A later attempt opened all 10,000. The [raw results](notout-launch-load-2026-12-24.json) include all five attempts.

## What needs to happen before a public launch

1. **Release the correct source.** Include the local rename and both untracked modules. Run continuous integration against that exact revision. Keep private files out of the release.
2. **Choose a launch traffic target.** The supplied deployment uses a shared 1,000 simulations per minute and 512 queued jobs per replica. Test the planned mix of new visits, page loads, simulations, retries and leaderboard reads through the actual HTTPS endpoint, including repeated peaks. Measure errors and the 30-second submission deadline from outside the server. Increasing the queue by itself can increase how long players wait.
3. **Verify the real host.** Replace example hostnames and credentials, configure DNS and certificate renewal, and check the production PostgreSQL and Redis services. Verify process restart, rollback, operator alert delivery and restoration from the actual off-host backup destination. The tests here used temporary local services. The public deployment was intentionally left untouched.
4. **Complete the [device checklist](../ops/device-check.md).** Check Safari and Chrome on physical phones, downloads, the native share and clipboard flows, keyboard access, screen readers, weak connectivity and a full tournament. Browser emulation covers layout and interactions but leaves hardware-specific behavior unverified.
5. **Set up player support and clear publication permissions.** The reporting link currently sends players to instructions without a public contact. Configure a monitored address or HTTPS page and rehearse a removal request. Confirm permissions for supplementary roster data and branding. A browser identity is the unit of Daily competition. Avoid promising one verified person per entry.

See the [deployment guide](../ops/README.md) for configuration, backup and rollback details.
