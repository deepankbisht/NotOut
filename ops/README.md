# 100xCricket deployment guide

This is an optional Linux deployment. The local preview continues to use `npm run start:local` or `npm run start:wifi`. No domain, certificate, managed database or public service is created by a build.

## Layout

| Traffic | Destination |
| --- | --- |
| HTTP and HTTPS | Nginx on 80 and 443 using [nginx.conf](nginx.conf) |
| Pages, static assets and public health checks | Next.js at 127.0.0.1 on 3000 |
| Exact path /api/game | Two Node processes at 127.0.0.1 on 3101 and 3102, using the site's GET and POST handlers |
| Health and aggregate game metrics | Local monitor reads /api/health on each process and /internal/metrics on both game ports |
| Durable state | Dedicated PostgreSQL database, including the signing key, old rankings and compact or plain scorecards |
| Temporary state | Private Redis with no eviction for shared limits and short-lived leaderboard caching |

Use a dedicated host with systemd. One web process and two game processes share that host. A host outage takes down all three. Plan redundant hosts and an external health check if your availability target requires failover. Use [Next.js self-hosting guidance](https://nextjs.org/docs/app/guides/self-hosting) when extending the deployment.

## Prepare a candidate

1. Install the Node version in `.nvmrc` at `/usr/bin/node` or adjust the unit paths. Build for the host OS and architecture. Install Nginx, OpenSSL, age, matching PostgreSQL client tools and a Redis server for local tests. Run the checks in the [project README](../README.md) and `CRICKET_TEST_OPS=1 npm run test:scale` as an unprivileged user. Verify the [physical devices](device-check.md) on staging.
2. Create unprivileged Linux accounts `cricket` and `cricket-backup`. Create root-owned directories `/srv/100xcricket/releases` and `/etc/100xcricket`. Copy the complete contents of `.next/standalone/`, including the hidden `.next` directory, into a new release directory such as `/srv/100xcricket/releases/build-101`. Keep releases readable by the services and writable only by the operator. Keep configuration outside every release.
3. Provision a private PostgreSQL database with separate migration owner, runtime and backup logins. Restrict access to the intended network and enable provider backups and point-in-time recovery. Run `npm run db:migrate` from the checkout with the migration owner's connection in `CRICKET_DATABASE_URL`. For an existing SQLite board read the [import procedure](../README.md#shared-services) first. Apply [grants.sql](grants.sql) as the owner using `psql -X -v ON_ERROR_STOP=1 -f ops/grants.sql` with the intended libpq environment. The runtime role needs no schema ownership, ability to delete runs or permission to change the signing key. Budget 12 PostgreSQL connections per pool plus maintenance headroom.
4. Supply secrets at runtime from private storage. Create `/etc/100xcricket/app.env` from [app.env.example](app.env.example), root-owned mode 0600. Provide URL-encoded credentials for the runtime role and dedicated Redis user. The launcher requires a canonical HTTPS origin, an environment-specific namespace, a PostgreSQL URL with `?sslmode=verify-full` and a `rediss://` URL for remote services. Use `NODE_EXTRA_CA_CERTS` for additional trusted CAs if necessary. Each replica must have the same database and namespace. Keep benchmark settings out of this file. Leave `CRICKET_SUPPORT` blank in private previews. For a public release provide a monitored HTTPS contact page or email.
5. Create `/etc/100xcricket/monitor.env` with only the same `CRICKET_ORIGIN` and `CRICKET_QUEUE_LIMIT`. Prepare backups below. Install the files in [systemd](systemd) under `/etc/systemd/system`. Run `systemd-analyze verify` on the installed units and `systemctl daemon-reload`. Confirm the service users can read the release.
6. Configure DNS and a valid certificate with automated renewal. Replace every `cricket.example` in [nginx.conf](nginx.conf) and install the result in the Nginx http context. The template uses `/etc/100xcricket/fullchain.pem` and `privkey.pem`. Restrict the private key to Nginx. Test with `nginx -t` before reloading. Expose only the intended web ports to players. The template assumes Nginx receives traffic directly. If operating behind another proxy, restrict trusted source ranges before enabling client IP forwarding. Tune [request limits](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html) for shared networks. Size worker connections and file limits for both incoming and upstream connections. Keep HTML and the game API out of shared caches.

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

Verify the public HTTPS homepage, a Daily preview, an unranked tournament and a previously signed test browser. Confirm cookie flags, no public metrics and certificate renewal. Keep a compatible previous release. To switch back, run `node activate.mjs build-100` with its actual ID. Use a release that reads existing compressed results. Disabling `CRICKET_COMPACT_RUNS` only changes future writes. Activation never modifies the database schema or rolls back data.

## Monitor and recover

- The once-per-minute monitor checks all three services plus the HTTPS homepage and Daily leaderboard. It records aggregate counter snapshots under its systemd state directory. It reports queue depth at 75%, any observed PostgreSQL connection waiters, 5xx responses at 1%, 429 responses at 5%, more than 5% of GETs above two seconds or POSTs above 20 seconds, and under 10% free space on the release filesystem. Short spikes between probes can be missed. Scrape the two local metrics endpoints for longer-term analysis.
- Service failures emit local journal alerts tagged `cricket-alert`. Route those to an assigned operator and test delivery. Configure separate external probes for host loss, certificate expiry, database connections, replication lag, disk, Redis memory, edge rejections, overdue backups and failed renewals. No remote notifications are configured by this repository.
- Use a private backup mount at `/var/backups/100xcricket` with hard-link support. The backup account must be able to write there. Configure retention and immutable copies on independent storage. Create `/etc/100xcricket/backup.env` from [backup.env.example](backup.env.example) with the public age recipient. Keep the decryption key offline. Store the libpq password file as mode 0600 owned by `cricket-backup`. The timer starts daily at 02:10 UTC with up to five minutes of jitter. Test immediately with `systemctl start cricket-backup.service`. Confirm the encrypted object off the application host. The script never prunes archives.
- The [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) archive contains one database. Recreate roles and grants separately. Test recovery periodically and before upgrades. Use an isolated recovery machine with an encrypted scratch volume for `TMPDIR`, a **blank** database and the offline identity. Set libpq variables including `PGDATABASE` and `PGPASSFILE` for that database. Then run `RESTORE_EMPTY_DATABASE=cricket_rehearsal AGE_IDENTITY=/private/key.txt bash ops/restore.sh /private/backup.dump.age` with the intended name and paths. Decryption finishes before the single-transaction restore. Compare row counts, old results, leaderboard positions and session continuity. Measure elapsed time, document any lost writes and reapply removals before cutover. Use a new Redis namespace after recovery. Stop writes and validate the replacement before switching any live traffic.

## Privacy and release gates

A public leaderboard nickname does not establish ownership. Operators should record only the reported name, board and IST date, then review the matching entries using a separate restricted operator account. Never request browser cookies or export scorecards, identifiers or signing keys to a ticket. For abusive names, change only the confirmed row's `team_name` to a neutral label in a reviewed transaction. The original remains in that browser's saved scorecard. For a verified removal, delete the confirmed run including its scorecard. Check the legacy table separately. Review affected rows before committing and roll back ambiguous changes. A removal may reopen that day's entry. Recheck both public boards after cache expiry (10 seconds) and track outstanding removals until backups expire.

Keep the [Cricsheet attribution and licence](https://cricsheet.org/licensing/). Review supplementary data, branding permissions, operator contact and retention requirements before launch. Set capacity and recovery objectives, test sustained traffic through the target HTTPS deployment from a separate generator, and complete the [device checks](device-check.md). The [local measurements](../reports/production-readiness.md) describe the simulator workload on one machine.
