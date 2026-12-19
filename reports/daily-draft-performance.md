# Daily Draft performance and recovery

**The final 1,000-player run met the browser deadline. The 10,000-player bursts did not meet it consistently.** Every result in these tests was saved and retrieved on a second server. The test client waits up to 90 seconds. A real browser starts checking for a saved run after 30 seconds and can still time out.

## Local measurements

Each row links to the raw report. Times are seconds. The last two rows are from the final build. All runs used the same challenge, 64 distinct XIs, rotating captains, two local Node.js servers with two workers each, PostgreSQL and Redis. Each used a new disposable database.

| Build and workload | Saved and matched | Median submit | p95 submit | Max submit | Submits over 30 s | p95 restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Initial build with tie-break fixes](load-10000-1797633321145.json) | 10,000 | 26.586 | 41.239 | 41.699 | 4,243 | 0.126 |
| [Reduced simulation allocations](load-10000-1797633478686.json) | 10,000 | 20.031 | 34.045 | 34.490 | 1,679 | 0.108 |
| [Compact PostgreSQL writes](load-10000-1797633582968.json) | 10,000 | 16.450 | 29.643 | 30.095 | 152 | 0.100 |
| [Experimental read batching, removed](load-10000-1797633688036.json) | 10,000 | 15.055 | 34.026 | 34.689 | 1,479 | 0.196 |
| [Final build, compact writes](load-10000-1797633856973.json) | 10,000 | 19.384 | 54.614 | 72.655 | 3,306 | 0.633 |
| [Final build, compact writes](load-1000-1797633868120.json) | 1,000 | 2.512 | 3.146 | 3.184 | 0 | 0.228 |

The final large burst also logged a board cache invalidation warning. The cache expires after ten seconds. Both boards and individual scorecard digests passed the final checks. The experiment does not measure how long a live board could have been stale during the burst.

The generator shared the same eight CPU cores and 8 GiB of RAM as the services. Machine load varied substantially, so these individual timings cannot isolate how much each change contributed. Replaying 128 seeded tournaments before and after the simulation optimization produced identical serialized scores.

## Deployment implications

- The generator opens one connection per browser before releasing all submissions together. The test overrides the shared quota to 12,000 per minute and uses a queue limit of 10,000 per replica. Deployed defaults are 1,000 per minute and 512 queued per replica. Keep limits tied to measured capacity.
- The normal browser checks for a saved result for up to 16 additional seconds after a dropped response. It never automatically submits a second lineup. This recovery was tested separately with a dropped POST and a failed first lookup. The load generator does not model those extra reads. A very late result may require the user to reopen Daily Draft on the same browser before the draw resets.
- Before planning for 10,000 simultaneous submissions, run repeated peak and sustained tests on staging with a separate load generator, realistic network latency and HTTPS. Track deadline misses, queue wait, memory, CPU, cache invalidation, database latency and 429/503 responses. Measure gameplay and interaction latency separately on real phones.

See [local test setup](../README.md#local-postgresql-and-redis) and [compact write compatibility](../README.md#optional-compact-postgresql-writes).
