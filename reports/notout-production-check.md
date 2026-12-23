# NotOut production configuration check

24 December 2026 IST · Local release · Node 24.24.0 · Next.js 16.5.3

**Both final bursts passed the local API acceptance checks.** All 10,000 distinct XIs were saved and verified on the other server. The p95 submission was 25.140 seconds, the slowest took 25.418 seconds, and there were no deadline misses or HTTP errors. Recovery p95 was 123 ms. This leaves about 4.6 seconds at the tail before the browser timeout on this one machine. Public launch still depends on the staging checks below.

## What was tested

The [earlier review](notout-launch-review-2026-12-24.md) found that only 1,000 of 10,000 simultaneous submissions were saved with the old production limits. The new [capacity profile](../ops/capacity.mjs) ships in the release. The production launcher rejects stale overrides. Both the deployment and test start two game services through `ops/start.mjs`, with two workers per service, room for 6,000 queued jobs each, 12,000 simulations per minute shared through Redis, 20 per browser and compact PostgreSQL writes. The benchmark verifies the settings exposed by **both** listeners before sending traffic. It uses the restricted runtime role and a disposable PostgreSQL database and Redis service. The user's live preview is separate.

One 8-core Mac with 8 GiB of RAM ran the load generator and the services. Each simulated player signed in on a separate connection before a common submission barrier. The test checks 10,000 distinct secure cookies, 10,000 warm connections, 10,000 simultaneous outstanding submissions and the number of rows and distinct browsers. It decodes each result, verifies team name, captain, tournament length and both XIs, then restores each tournament through the other replica at concurrency 96. It compares the full scorecard digests and checks the Daily and All-time boards and a personal rank outside the top 100.

Timing includes response transfer and client validation. The generator can observe a late response for up to 90 seconds to separate slowness from data loss. The acceptance limits remain 30 seconds for submission and 12 seconds for login or restore. The 10,000 submissions used HTTP over loopback to the production game upstreams with the configured HTTPS origin and host. They did not traverse Nginx, public TLS, a web renderer or a mobile network. All clients on this machine share one IP, so the genuine per-IP limits apply to the separate local HTTPS checks.

## Burst results

All timings below are in seconds. Each row links to the raw results. Each run used fresh services and a new database. Earlier iterations are included to show deadline failures.

| Run | XIs | Saved and verified | Submit p50 | p95 | p99 | Max | Over 30s | Restore p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Production profile](load-10000-1798065872508.json) | 10000 | 10000 | 19.427 | 33.470 | 34.108 | 34.262 | 1683 | 0.089 |
| [Worker diagnostics](load-10000-1798066035482.json) | 64 | 10000 | 18.617 | 35.820 | 36.737 | 37.226 | 2104 | 0.174 |
| [Larger batches](load-10000-1798066098321.json) | 64 | 10000 | 15.197 | 30.538 | 30.986 | 31.063 | 928 | 0.111 |
| [Compressed storage](load-10000-1798066371831.json) | 10000 | 10000 | 20.102 | 33.500 | 34.032 | 34.212 | 1947 | 0.087 |
| [Compressed responses](load-10000-1798066535696.json) | 64 | 10000 | 26.389 | 33.149 | 33.682 | 33.768 | 3503 | 0.110 |
| [Two verification threads](load-10000-1798066595292.json) | 64 | 10000 | 11.225 | 19.695 | 19.850 | 19.940 | 0 | 0.127 |
| [Distinct XIs, final release](load-10000-1798066875060.json) | 10000 | 10000 | 17.365 | 25.140 | 25.303 | 25.418 | 0 | 0.123 |

The first iterations fixed admission failures, but many sessions still exceeded 30 seconds. Larger transactions and faster compression alone did not reliably fix latency. The packaged service can now reuse the worker's compressed JSON envelope on fresh submissions from clients advertising Zstandard. Other clients receive plain JSON. A conflicting submission still receives only the database winner. Older saved results remain readable.

The single-threaded generator spent time decoding and checking thousands of large responses on the same event loop that serviced every socket. The last two tests used two client verification threads, with all decoding, parsing, checks and hashing still timed. Changes to client processing and service code both affect the measurements. The timing improvement cannot be attributed solely to the server. The mixed HTTPS suite exercises the uncompressed fallback at small scale.

## Release checks

- TypeScript and production packaging passed. The Node test runner passed 66 unit tests. Playwright passed 108 tests covering API behavior, a 128-session burst, gameplay, archives, reports and rankings. The six device and theme profiles use Chromium with Pixel 7 emulation, WebKit with iPhone 13 emulation and desktop Firefox in Pavilion and Night Game.
- The detached release was checked for private files, packaged operator tools, 1,437 page requests, saved-result recovery and restart behavior.
- The service suite passed five storage and concurrency tests, one HTTPS suite and 17 PostgreSQL-backed HTTP and load tests. These include same-name removal, verification failure, signed sessions across replicas, encrypted backup and restore, plus a monitor that detects a stale backup timestamp.
- The local Nginx test used a trusted temporary certificate, the packaged web process, both production game servers, three waves of five simulated players and a separate deliberate rate-limit burst. It checked redirects, secure cookie flags, host and origin checks, body limits, structured retry hints, access restrictions, reporting and result recovery. No IP limiter was disabled.
- npm audit reported zero known vulnerabilities, 165 verified registry signatures and 117 verified attestations. These checks do not certify the absence of vulnerabilities.
- The preview rankings were unchanged before and after the local tests. No public infrastructure was provisioned.

## Public launch decision

Use the [deployment guide](../ops/README.md) for release, rollback, inbox and data-source checks. Before public launch, verify sustained and repeated peaks across real clients on the intended HTTPS host, including uncompressed responses and page traffic. Test certificate renewal, restart and rollback with compatible readers, off-host backup restoration and actual alert delivery. Assign the inbox to an operator, complete [physical device testing](../ops/device-check.md), and confirm rights for supplementary data and branding. These remain external launch checks.
