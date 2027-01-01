# NotOut deployment guide

This is an optional Linux deployment. The local preview continues to use `npm run start:local` or `npm run start:wifi`. No domain, certificate, managed database or public service is created by a build.

## Layout

| Traffic | Destination |
| --- | --- |
| HTTP and HTTPS | Nginx on 80 and 443 using [nginx.conf](nginx.conf) |
| Pages, static assets and public health checks | Next.js at 127.0.0.1 on 3000 |
| POST /api/report | Next.js on 127.0.0.1 port 3000 with a separate per-IP limit |
| Exact path /api/game | Two Node processes at 127.0.0.1 on 3101 and 3102, using the site's GET and POST handlers |
| Health and aggregate game metrics | Local monitor reads /api/health on each process and /internal/metrics on both game ports |
| Durable state | Dedicated PostgreSQL database, including the signing key, old rankings and compact or plain scorecards |
| Temporary state | Private Redis with no eviction for shared limits and short-lived leaderboard caching |

Use a dedicated host with systemd. One web process and two game processes share that host. A host outage takes down all three. Plan redundant hosts and an external health check if your availability target requires failover. Use [Next.js self-hosting guidance](https://nextjs.org/docs/app/guides/self-hosting) when extending the deployment.

## Prepare a candidate

1. Install the Node version in `.nvmrc` at `/usr/bin/node` or adjust the unit paths. Build for the host OS and architecture. Install Nginx, OpenSSL, age, matching PostgreSQL client tools and a Redis server for local tests. Run the checks in the [project README](../README.md) and `CRICKET_TEST_OPS=1 npm run test:scale` as an unprivileged user. Verify the [physical devices](device-check.md) on staging.
2. Create unprivileged Linux accounts `cricket` and `cricket-backup`. Create root-owned directories `/srv/notout/releases` and `/etc/notout`. Copy the complete contents of `.next/standalone/`, including the hidden `.next` directory, into a new release directory such as `/srv/notout/releases/build-101`. Keep releases readable by the services and writable only by the operator. Keep configuration outside every release.
3. Provision a private PostgreSQL database with separate migration owner, runtime and backup logins. Restrict access to the intended network and enable provider backups and point-in-time recovery. Run `npm run db:migrate` from the checkout with the migration owner's connection in `CRICKET_DATABASE_URL`. For an existing SQLite board read the [import procedure](../README.md#shared-services) first. Apply [grants.sql](grants.sql) as the owner using `psql -X -v ON_ERROR_STOP=1 -f ops/grants.sql` with the intended libpq environment. The runtime role needs no schema ownership, ability to delete runs or permission to change the signing key. Budget 12 PostgreSQL connections per pool plus maintenance headroom.
   For the optional top 100 naming feature, run the migration and apply the current grants before starting the new release. Existing entries retain their names. The runtime needs column-level update access to `team_name` and `name_pending` on `cricket.runs`. Readiness checks both privileges.
4. Supply secrets at runtime from private storage. Create `/etc/notout/app.env` from [app.env.example](app.env.example), root-owned mode 0600. Provide URL-encoded credentials for the runtime role and dedicated Redis user. The launcher requires a canonical HTTPS origin, an environment-specific namespace, a PostgreSQL URL with `?sslmode=verify-full` and a `rediss://` URL for remote services. Use `NODE_EXTRA_CA_CERTS` for additional trusted CAs if necessary. Each replica must have the same database and namespace. The release includes [a single capacity profile](capacity.mjs) for production and load testing. Remove old worker, quota, queue and compact-write overrides. The launcher rejects mismatches. The in-game reporting form works without `CRICKET_SUPPORT`. Set that variable only to provide a second contact channel.
5. Create `/etc/notout/monitor.env` with only the same `CRICKET_ORIGIN`. Prepare backups below. Install the files in [systemd](systemd) under `/etc/systemd/system`. Run `systemd-analyze verify` on the installed units and `systemctl daemon-reload`. Confirm the service users can read the release.
6. Configure DNS and a valid certificate with automated renewal. Replace every `cricket.example` in [nginx.conf](nginx.conf) and install the result in the Nginx http context. The template uses `/etc/notout/fullchain.pem` and `privkey.pem`. Restrict the private key to Nginx. Test with `nginx -t` before reloading. Expose only the intended web ports to players. The template assumes Nginx receives traffic directly. If operating behind another proxy, restrict trusted source ranges before enabling client IP forwarding. Tune [request limits](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html) for shared networks. Size worker connections and file limits for both incoming and upstream connections. For 10,000 simultaneous proxied requests budget at least 20,000 descriptors plus headroom across Nginx workers. Start with `worker_processes auto`, `worker_rlimit_nofile 65536`, a matching systemd limit and `worker_connections 32768` in the events block. Verify the actual limits and available memory on the target. Keep HTML and the game API out of shared caches.

## Release and rollback

Copy `ops/activate.mjs` and `ops/release.mjs` together into a trusted, root-owned operator directory. Use the following from that directory with service administration privileges. Keep the edge out of rotation on the first deployment until smoke checks pass.

```sh
node activate.mjs build-101
systemctl enable cricket@3000 cricket@3101 cricket@3102
systemctl enable --now cricket-monitor.timer cricket-backup.timer
systemctl start cricket-monitor.service
journalctl -u cricket-monitor.service -n 20
```

Activation checks the release layout, takes a directory lock, atomically switches the `current` symlink and restarts each game process followed by the web process. It probes readiness and metrics or page content. A failed restart or probe restores the previous link and restarts the services, or stops a failed first installation. A failed activation always exits nonzero. Inspect the link, service status, logs and underlying dependencies before retrying. After a host crash, check for an interrupted activation before clearing a stale `.activating` lock. Expect a short interruption when restarting the single web process.

Verify the public HTTPS homepage, a Daily preview, an unranked tournament and a previously signed test browser. Confirm cookie flags, no public metrics and certificate renewal. Keep a compatible previous release. To switch back, run `node activate.mjs build-100` with its actual ID. For the first Zstandard release, drain traffic and stop all old writers before enabling it, or stage a reader-compatible release first. A rollback after the first new write requires a release that reads `zstd2:`, `zstd1:`, `gzip1:` and plain JSON. Rehearse that rollback before accepting live traffic. Activation never modifies the database schema or rolls back data.

## Monitor and recover

- The once-per-minute monitor checks all three services plus the HTTPS homepage and Daily leaderboard. It records aggregate counter snapshots under its systemd state directory. It reports queue depth at 75%, any observed PostgreSQL connection waiters, 5xx responses at 1%, 429 responses at 5%, more than 5% of GETs above two seconds or POSTs above 20 seconds, and under 10% free space on the release filesystem. Short spikes between probes can be missed. Scrape the two local metrics endpoints for longer-term analysis.
- After the first successful encrypted backup, the backup unit touches a timestamp at `/var/lib/notout-backup/last-success`. The monitor alerts on a missing or invalid marker or an age over 26 hours. Start the backup service once and verify the destination before enabling the monitor. Independently test restorability.
- Service failures emit local journal alerts tagged `cricket-alert`. Route those to an assigned operator and test delivery. Configure separate external probes for host loss, certificate expiry, database connections, replication lag, disk, Redis memory, edge rejections, overdue backups and failed renewals. No remote notifications are configured by this repository.
- Use a private backup mount at `/var/backups/notout` with hard-link support. The backup account must be able to write there. Configure retention and immutable copies on independent storage. Create `/etc/notout/backup.env` from [backup.env.example](backup.env.example) with the public age recipient. Keep the decryption key offline. Store the libpq password file as mode 0600 owned by `cricket-backup`. The timer starts daily at 02:10 UTC with up to five minutes of jitter. Test immediately with `systemctl start cricket-backup.service`. Confirm the encrypted object off the application host. The script never prunes archives.
- The [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) archive contains one database. Recreate roles and grants separately. Test recovery periodically and before upgrades. Use an isolated recovery machine with an encrypted scratch volume for `TMPDIR`, a **blank** database and the offline identity. Set libpq variables including `PGDATABASE` and `PGPASSFILE` for that database. Then run `RESTORE_EMPTY_DATABASE=cricket_rehearsal AGE_IDENTITY=/private/key.txt bash ops/restore.sh /private/backup.dump.age` with the intended name and paths. Decryption finishes before the single-transaction restore. Compare row counts, old results, leaderboard positions and session continuity. Measure elapsed time, document any lost writes and reapply removals before cutover. Use a new Redis namespace after recovery. Stop writes and validate the replacement before switching any live traffic.

## Private inbox

The About page sends structured JSON to `POST /api/report`. Players can report a name or ask for removal. There is no public list or lookup. The production web role can insert reports but cannot read or delete them. Identical open cases merge. A removal request stores the existing hashed browser identifier only when a signed session matches the day, competition version, board and name. Missing or unmatched cookies leave the case unverified. No cookie, free-text message, email or IP is saved with a report.

Designate an operator to check pending cases daily. Keep the terminal private. Use the database appropriate to the running instance.

| Setup | List oldest 100 open cases |
| --- | --- |
| Running local PostgreSQL preview | `npm run inbox -- --local list` |
| Local SQLite checkout | Set `CRICKET_DB_PATH` to the existing leaderboard and run `npm run inbox -- --sqlite list` |
| Production PostgreSQL | Supply `CRICKET_OPERATOR_DATABASE_URL` only to the operator process. Run `node ops/inbox.mjs list` from the packaged release |

Provision a separate operator login with [operator.sql](operator.sql). Use certificate verification for remote access. Keep operator credentials out of app.env and chat. Each case shows an ID, timestamp, board, team name, ranking date, category and match flag. Treat team names as untrusted text.

- Replace `list` with `resolve <id>` after handling a case. This deletes only the private report.
- Use `remove <id>` only after reviewing a verified removal request. This irreversibly deletes that specific closed draw entry, its scorecard and the report in one transaction. The tool refuses an open draw, a name-only report, an unverified request or a changed entry. Check both boards after cache expiry. A second run fails safely.
- Review abusive names and ambiguous cases manually. The inbox does not authorize removal by nickname. Restrict backup access and reapply approved removals if restoring a snapshot taken before removal.

## Privacy and release gates

A public leaderboard nickname does not establish ownership. Operators should record only the reported name, board and IST date, then review the matching entries using a separate restricted operator account. Never request browser cookies or export scorecards, identifiers or signing keys to a ticket. For abusive names, change only the confirmed row's `team_name` to a neutral label in a reviewed transaction. Also clear `name_pending` to close any open naming prompt. For a verified removal, delete the confirmed run including its scorecard. Check the legacy table separately. Review affected rows before committing and roll back ambiguous changes. Recheck both public boards after cache expiry (10 seconds) and track outstanding removals until backups expire.

Track clearance separately from technical checks. Keep signed approvals or terms reviewed by the operator in a private record, with the source version and intended use.

| Material | Evidence and pending work |
| --- | --- |
| Match data and player aliases | [Cricsheet licensing](https://cricsheet.org/licensing/) and [bundled license](../data/CRICSHEET-LICENSE.txt). Retain attribution in About and verify credits after packaging. |
| Supplemental roles and player details | Review [IPL Analytics](https://github.com/omjanamanchi/ipl-analytics/blob/main/data/player_meta_ipl.csv), its upstream sources and [IPL lists](https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced). Record permission for the intended publication or replace the affected data before release. |
| Extra squad records | Confirm the basis for using [CREX season squads](https://crex.com/series/indian-premier-league-2008-8B/team-squad), including members without match appearances. |
| Name, competition and team branding | Confirm the NotOut name and proposed presentation for each launch market. Keep the independent fan game disclaimer visible. |

Keep the [Cricsheet attribution and licence](https://cricsheet.org/licensing/). Review supplementary data, branding permissions, operator contact and retention requirements before launch. Set capacity and recovery objectives, test sustained traffic through the target HTTPS deployment from a separate generator, and complete the [device checks](device-check.md). The [local measurements](../reports/notout-production-check.md) describe the simulator workload on one machine.
