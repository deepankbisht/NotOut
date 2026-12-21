# 100xCricket production readiness

**20 December 2026 · Private preview verified. Public launch pending.**

The production build works locally on Node 24.24.0 with Next.js 16.5.3. The application passed the release checks below. The clearest capacity limit is the 10,000-player burst. All results persisted, but **2,807 submissions exceeded the browser's 30-second deadline**. Keep the ordinary queue limits and verify capacity on the target infrastructure before advertising that scale.

This review covers the working tree based on `99bcbef`. Tests used disposable services except for read-only page and health checks against the existing private preview. No public endpoint, DNS record, analytics service or external tunnel was created.

## What changed for players

- If the gateway loses a response after Daily Draft has saved a result, the client checks for that result using reads only. A test simulates a JSON 504 after a successful write and confirms exactly one submission. A separate test covers an interrupted connection and a failed first lookup.
- The draft uses clearer player and keeper labels, keyboard-accessible order lists and a mobile layout that keeps the play action reachable after captain selection.
- [About and privacy](../app/about/page.tsx) explains the browser cookie, saved Daily results, public team names, lineup reveal at midnight IST, shared links and sources. The confirmation dialog reminds players to use a nickname.
- The public sitemap uses the configured HTTPS origin. Results, API responses and shared XI or challenge links carry noindex headers. Previews have no sitemap entries and discourage indexing. Anyone with a shared link can still read the lineup. See Google's guidance on [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) and [noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing).

## Verification record

| Check | Observed outcome |
| --- | --- |
| TypeScript and production packaging | Passed. The detached copy starts with its own worker, scripts and IPL archive. The package excludes local databases, environment files, private instructions and keys. |
| Dependency review | npm reported zero known vulnerabilities and verified registry signatures for all 165 audited packages. It verified attestations for 117. Next.js and Playwright were updated to 16.5.3 and 1.66.1. |
| Unit tests | 56 passed, including player eligibility, ratings, lineup validation, midnight rollover, simulation, playback, session handling, safe logs and configuration. |
| Application suite | 62 passed, covering the HTTP API, Chromium, emulated Android and iPhone profiles, Firefox, and a 128-session SQLite test. |
| Accessibility | axe reported no violations for the selected WCAG A and AA rules on 11 pages and three game states. The layout suite checked 13 widths from 320 to 1,440 CSS pixels. |
| Release suite | Passed. The detached app restored a Daily run after restart. It tested HTTPS cookie behavior through simulated TLS termination, unavailable storage, missing simulation code, recovery and search metadata. |
| Page coverage | All 1,437 pages returned HTTP 200 with expected content. The release test checks 1,436 sitemap URLs plus the excluded results page. That covers nine main pages, 19 seasons, 166 squads and 1,243 match scorecards. |
| PostgreSQL and Redis | Three migration, multi-instance and restore tests passed. All 15 additional API and concurrency checks passed with the normal limits. The 128-session test measured 734 ms at p95. |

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

| Simultaneous Daily submissions | Saved and read back | Median submit | p95 submit | Max submit | Over 30 s | p95 restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1,000](load-1000-1797789804457.json) | 1,000 | 1.296 s | 1.887 s | 1.917 s | 0 | 161 ms |
| [10,000](load-10000-1797789881209.json) | 10,000 | 19.829 s | 38.202 s | 39.080 s | 2,807 | 140 ms |

The generator and two Node replicas shared an eight-core, 8 GiB machine. The benchmark warmed loopback connections, used 64 distinct lineups, two simulation workers per replica, compact database writes, a 10,000-job queue and a 12,000-per-minute quota. It checked both leaderboards and restored scorecards. The generator waits up to 90 seconds. It does not reproduce the additional browser recovery traffic, TLS, page rendering or mobile latency.

Normal previews now use the application defaults of 512 queued jobs per replica and 1,000 simulations per minute across the shared service. Only the dedicated benchmark raises both automatically. These are admission limits. They do not guarantee a latency level. The [earlier performance runs](daily-draft-performance.md) also show timing variability.

For a planned 10,000-player event, use an independent load generator and the intended mix of distinct lineups, TLS, database size, cache state and client retries. Measure queue wait, simulation duration, write latency, rejected requests, recovery and eventual consistency separately. Add worker capacity where measurements justify it. Repeat until the agreed peak completes within the client deadline with no missing or duplicate results.

### Browser measurements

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

Use the [runtime and setup instructions](../README.md). In a clean checkout with the browser engines and PostgreSQL and Redis tools installed, run `npm ci`, `npm audit --audit-level=high`, `npm audit signatures`, `npm run check`, `npm test` and `npm run test:scale`. Run `npm run test:load -- 1000` for the smaller burst. Reserve `npm run test:load -- 10000` for an isolated machine with enough memory and open file descriptors. Both load commands target disposable loopback services.
