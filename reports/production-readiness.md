# 100xCricket production readiness

**23 December 2026 · Private preview verified. Public launch pending.**

The production build works locally on Node 24.24.0 with Next.js 16.5.3. The new game listener and PostgreSQL batching completed a local burst of **10,000 distinct XIs** inside the 30-second browser deadline. The [deployment files](../ops/README.md) keep conservative queue and rate limits. Before promising this concurrency, repeat the test on the intended infrastructure through its real HTTPS edge.

This review covers the working tree based on `5d01570`. Tests used disposable services except for read-only page and health checks against the private preview. No public endpoint, DNS record, analytics service or external tunnel was created. The Linux systemd units, real domain, managed services, certificate renewal and off-host alert delivery still require staging verification.

## What changed for players

- The rankings now link to reporting and data removal instructions. The support address is intentionally blank. A host can supply a public email or HTTPS contact page through `CRICKET_SUPPORT`.

- If the gateway loses a response after Daily Draft has saved a result, the client checks for that result using reads only. A test simulates a JSON 504 after a successful write and confirms exactly one submission. A separate test covers an interrupted connection and a failed first lookup.
- The draft uses clearer player and keeper labels, keyboard-accessible order lists and a mobile layout that keeps the play action reachable after captain selection.
- [About and privacy](../app/about/page.tsx) explains the browser cookie, saved Daily results, public team names, lineup reveal at midnight IST, shared links and sources. The confirmation dialog reminds players to use a nickname.
- The public sitemap uses the configured HTTPS origin. Results, API responses and shared XI or challenge links carry noindex headers. Previews have no sitemap entries and discourage indexing. Anyone with a shared link can still read the lineup. See Google's guidance on [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) and [noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing).

## Verification record

| Check | Observed outcome |
| --- | --- |
| TypeScript and production packaging | Passed. The detached copy starts with its own worker, scripts and IPL archive. The package excludes local databases, environment files, private instructions and keys. |
| Dependency review | npm reported zero known vulnerabilities and verified registry signatures for all 165 audited packages. It verified attestations for 117. Next.js and Playwright were updated to 16.5.3 and 1.66.1. |
| Unit tests | 62 passed, including eligibility, ratings, lineup validation, midnight rollover, simulation, playback, session handling, safe logs, alert thresholds and rollback with simulated service failures. |
| Application suite | 100 passed, covering the HTTP API, Chromium, emulated Android and iPhone profiles, Firefox, both themes and a 128-session SQLite test. |
| Accessibility | axe reported no violations for the selected WCAG A and AA rules on 11 pages and three game states. The layout suite checked 13 widths from 320 to 1,440 CSS pixels. |
| Release suite | Passed. The detached app restored a Daily run after restart. It tested HTTPS cookie behavior through simulated TLS termination, unavailable storage, missing simulation code, recovery and search metadata. |
| Page coverage | All 1,437 pages returned HTTP 200 with expected content. The release test checks 1,436 sitemap URLs plus the excluded results page. That covers nine main pages, 19 seasons, 166 squads and 1,243 match scorecards. |
| PostgreSQL and Redis | Four migration, multi-instance, metrics and encrypted recovery tests passed. All 16 additional API and concurrency checks passed under the restricted runtime role with normal limits. The 128-session test measured 880 ms at p95. |
| Local HTTPS | Nginx with an ephemeral certificate passed redirect, Host, origin, cookie flags, request size, rate limiting, hidden metrics, contact configuration, Daily write and readback checks. |
| Monitoring | The packaged monitor wrote snapshots for both replicas and reported a simulated service outage without exposing the error detail. Systemd scheduling and external alert delivery remain untested. |

The archive count agrees with [Cricsheet's IPL listings](https://cricsheet.org/downloads/). Tests reconcile scorecard runs, extras, dismissals, legal balls, over totals and corresponding player-season statistics. They verify internal consistency. Individual roster records have not all been independently reconciled with external sources.

The browser tests exercise Solo, Blind, Free and Daily drafts, custom roles, XI swaps, bowling plans, captain selection, friend challenges, Ultra fast playback, both innings and previous-match summaries. Identical team names are legal. The concurrent test checks that 128 sessions add exactly 128 entries and each receives its own result. It also checks personal rankings below the first 100.

## Security and reliability

| Area | Protection and evidence |
| --- | --- |
| Request handling | Public game traffic requires the configured origin. The game checks browser origin and fetch metadata, limits JSON bodies to 8 KiB and ten seconds, and validates lineups on the server. [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) |
| Sessions and competition | Signed browser cookies are scoped to the host. HTTPS sets Secure, HttpOnly, SameSite=Lax and the `__Host-` prefix. A database constraint limits each browser identity to one ranked result per draw and rules version. A new browser identity can still enter. [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) |
| Browser protection | A fresh nonce authorizes scripts on each rendered page. Frames are denied. HTML and game responses bypass shared caches. Inline style attributes remain allowed for the pitch. [Next.js CSP guidance](https://nextjs.org/docs/app/guides/content-security-policy) |
| Logs and credentials | Game, readiness and migration failures use known operational codes or fixed instructions. Avoid collecting cookie values, raw database errors, connection strings, team data or query strings in proxy logs. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) |
| Health checks | `/api/live` checks the running process. `/api/health` checks configuration, readable nonempty worker, leaderboard access and configured Redis. A dependency failure returns 503 without creating a player session. File checks cannot prove that every simulation succeeds. Keep an unranked gameplay check in staging. [Probe design](https://kubernetes.io/docs/concepts/workloads/pods/probes/) |
| Recovery | A custom-format PostgreSQL dump was restored into a fresh isolated database. The test compares both leaderboard formats, scorecards, the signing key and the identity sequence without printing their contents. [PostgreSQL backup and restore](https://www.postgresql.org/docs/current/backup-dump.html) |

This was a defensive engineering review and local verification. A clean npm result covers published dependency advisories. Deployed access controls, infrastructure and independent security assurance remain outside the local test.

## Capacity and response times

| Daily burst and configuration | Saved and read back | Median submit | p95 submit | Max submit | Over 30 s | p95 restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [10,000 through Next.js, prior release](load-10000-1797789881209.json) | 10,000 | 19.829 s | 38.202 s | 39.080 s | 2,807 | 140 ms |
| [1,000 on game listener, initial settings](load-1000-1797969981700.json) | 1,000 | 1.092 s | 1.733 s | 1.763 s | 0 | 131 ms |
| [10,000 on game listener, initial settings](load-10000-1797970036900.json) | 10,000 | 21.988 s | 35.798 s | 36.193 s | 2,811 | 103 ms |
| [10,000 after batching, 64 XIs](load-10000-1797970099350.json) | 10,000 | 13.568 s | 25.070 s | 25.576 s | 0 | 110 ms |
| [10,000 after batching, distinct XIs](load-10000-1797970349987.json) | 10,000 | 12.667 s | 24.160 s | 24.675 s | 0 | 72 ms |
| [1,000 on detached release, 64 XIs](load-1000-1797970987570.json) | 1,000 | 0.942 s | 1.319 s | 1.348 s | 0 | 74 ms |
| [10,000 on detached release, distinct XIs](load-10000-1797970925157.json) | **10,000** | **11.551 s** | **23.262 s** | **23.853 s** | **0** | **66 ms** |

The game listener uses the same session, lineup, tournament and ranking code as the web app. The first listener run missed the deadline for 2,811 players. The next runs allowed up to 72 active PostgreSQL-backed submissions per replica, up from 24, with batches of up to 32 writes or a 12 ms timer, previously eight writes or 5 ms. Batches order keys consistently across replicas. No database durability settings or client deadlines were relaxed.

The generator, PostgreSQL, Redis and two Node replicas shared an eight-core, 8 GiB Mac. The benchmark warmed loopback connections, used two simulation workers per replica, compact database writes, a 10,000-job queue per replica and a shared 12,000-per-minute quota. The last two runs used one distinct ordered XI per player. Earlier runs rotated captains across 64 XIs. Draft preparation was outside the measured window.

In the final run all 10,000 submissions were outstanding together. The burst took 24.091 s. Sign-in, submission, readback and board checks took 29.168 s in total. Each player received a full tournament with both XIs' figures and an identical saved response on the other replica. The checks counted distinct saved sessions, both top 100 boards and a personal ranking below the top 100. The generator allows 90 seconds to distinguish failures from responses exceeding the 30-second submission deadline. This direct API test excludes browser rendering, recovery traffic, HTTPS overhead, mobile latency and sustained public traffic.

Normal previews now use the application defaults of 512 queued jobs per replica and 1,000 simulations per minute across the shared service. Only the dedicated benchmark raises both automatically. These are admission limits. They do not guarantee a latency level. The [earlier performance runs](daily-draft-performance.md) also show timing variability.

For a planned 10,000-player event, use an independent load generator and the intended mix of distinct lineups, TLS, database size, cache state and client retries. Measure queue wait, simulation duration, write latency, rejected requests, recovery and eventual consistency separately. Add worker capacity where measurements justify it. Repeat until the agreed peak completes within the client deadline with no missing or duplicate results.

### Earlier browser measurements from 20 December

Fresh Chromium contexts on loopback, one sample per page and device profile. No network or CPU throttling. Largest contentful paint was 196, 152 and 100 ms on desktop for Home, Free Draft and the 2026 season page. In Pixel 7 emulation it was 72, 92 and 96 ms. Encoded JavaScript observed at network idle was 147, 247 and 144 KiB respectively. There were no page exceptions. These are lab observations only.

Measure real visitor experience separately for desktop and mobile. Target p75 LCP at or below 2.5 seconds, INP at or below 200 ms and CLS at or below 0.1, following [Core Web Vitals](https://web.dev/articles/vitals). No production field measurements were collected.

## Public launch checklist

1. **Domain and traffic.** Set the canonical HTTPS origin and keep Node, PostgreSQL and Redis private. Terminate TLS at a trusted reverse proxy that preserves the public host, overwrites forwarded headers and applies per-client throttling, size limits and timeouts. Verify redirect behavior, certificate renewal, cache policy and secure cookies on the real domain. Follow the [Next.js production checklist](https://nextjs.org/docs/app/guides/production-checklist) and [self-hosting guidance](https://nextjs.org/docs/app/guides/self-hosting).
2. **Operations.** Use restricted service accounts, a secret manager and separate credentials per environment. Set alerts for readiness failures, 429 and 503 rates, slow submissions, queue growth, database pool saturation, storage and Redis memory. Assign an incident contact and agree on acceptable downtime and data loss.
3. **Backups and rollback.** Schedule encrypted backups, protect the signing key inside them and rehearse a timed restore from the actual backup destination. Verify historical rankings and a signed test browser after recovery. Keep a prior compatible build. Disable compact writes before rollback and retain a reader that understands any already packed rows. Avoid restoring over a live board.
4. **Privacy and competition.** Publish operator contact, retention and removal procedures and a way to report abusive team names. Confirm the applicable privacy and competition requirements for the audience. Keep the current browser-based contest casual. Stronger identity controls would be needed for a one-person entry rule.
5. **Data and branding.** Preserve [Cricsheet attribution](https://cricsheet.org/licensing/) and the bundled licence. Confirm publication rights for supplementary IPL lists, CREX and IPL Analytics metadata, as well as any league or franchise branding, before public distribution.
6. **Device sign-off.** Test an actual iPhone and Android phone with touch, zoom, keyboard, downloads, clipboard, slow connections and a full tournament. Include VoiceOver and TalkBack. Use [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and supplement [automated checks](https://playwright.dev/docs/accessibility-testing) with manual review.

## Repeat the checks

Use the [runtime and setup instructions](../README.md). Install the browser engines, PostgreSQL, Redis, Nginx, OpenSSL and age. Run `npm ci`, `npm audit --audit-level=high`, `npm audit signatures`, `npm run check`, `npm test` and `CRICKET_TEST_OPS=1 npm run test:scale`. Run `npm run test:load -- 1000` for the smaller burst. To repeat the final test, use `CRICKET_DISTINCT_TEAMS=1 npm run test:load -- 10000` on an isolated machine with sufficient RAM and open file descriptors. Both load commands target disposable loopback services.
