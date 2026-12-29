// Dedicated loopback upstream for /api/game. The same route handlers serve local Next.js previews.
import {createServer, type IncomingMessage, type ServerResponse} from "node:http";
import {Readable} from "node:stream";
import {NextRequest} from "next/server";
import {GET, submitGame} from "../app/api/game/handler";
import {GET as health} from "../app/api/health/route";
import {GET as live} from "../app/api/live/route";
import {publicOrigin} from "../lib/game-origin";
import {simulationSettings} from "../lib/simulation-settings";
import {closeWorkers, queueDepth, workerStats} from "../lib/workers";
import {closeDatabase, pendingConnections} from "../lib/postgres";
import {closeCache} from "../lib/shared-cache";
import {serviceFailure} from "../lib/service-failure";
import {GameMetrics} from "../lib/game-metrics";

const port = Number(process.env.PORT);
const origin = publicOrigin(process.env.CRICKET_ORIGIN);
if (!Number.isInteger(port) || port < 1 || port > 65535 ||
    (!origin && process.env.CRICKET_DISPOSABLE !== "1") ||
    !process.env.CRICKET_DATABASE_URL || !process.env.CRICKET_REDIS_URL) {
  throw new Error("Configure a port, HTTPS origin, PostgreSQL and Redis for the game listener");
}
const settings = simulationSettings();
const gauges = [
  "cricket_worker_threads " + settings.threads,
  "cricket_queue_limit " + settings.queue,
  "cricket_minute_limit " + settings.limit,
  "cricket_compact_runs " + Number(process.env.CRICKET_COMPACT_RUNS === "1"),
  "cricket_production " + Number(Boolean(origin) && process.env.NODE_ENV === "production" && process.env.CRICKET_DISPOSABLE !== "1"),
].join("\n") + "\n";
const metrics = new GameMetrics();
const server = createServer({headersTimeout: 10_000, requestTimeout: 12_000, maxHeaderSize: 16384}, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  void dispatch(req, res).catch(error => {
    console.error(serviceFailure("listener", error));
    if (!res.headersSent) res.writeHead(503);
    res.end();
  });
});

async function dispatch(req: IncomingMessage, res: ServerResponse) {
  const path = req.url?.split("?", 1)[0];
  if (path === "/internal/metrics" && req.method === "GET") {
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    const stats = workerStats();
    res.end(gauges + "cricket_simulations_total " + stats.completed + "\ncricket_worker_backlog " + stats.backlog + "\n" +
      metrics.text(queueDepth(), pendingConnections()));
    return;
  }
  let reply: Response;
  if (req.method === "GET" && path === "/api/health") reply = await health();
  else if (req.method === "GET" && path === "/api/live") reply = live();
  else if (path === "/api/game") {
    const method = req.method;
    if (method !== "GET" && method !== "POST") {
      res.writeHead(405, {Allow: "GET, POST"}).end();
      return;
    }
    const observe = metrics.begin(method);
    res.once("close", () => observe(res.writableFinished ? res.statusCode : 499));
    const headers = new Headers();
    for (const key of ["host","origin","sec-fetch-site","cookie","accept-encoding","content-type","content-length"]) {
      const value = req.headers[key];
      if (typeof value === "string") headers.set(key, value);
    }
    // Do not trust forwarding headers to construct the origin. The route verifies Host and Origin.
    const url = (origin?.origin ?? "http://127.0.0.1:" + port) + req.url;
    const request = new NextRequest(url, {method, headers, ...(method === "POST" && {
      body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: "half" as const,
    })});
    reply = await (method === "POST" ? submitGame(request, headers.get("accept-encoding")) : GET(request));
    if (!req.complete) res.setHeader("Connection", "close");
  } else {
    res.writeHead(404).end();
    return;
  }
  const body = Buffer.from(await reply.arrayBuffer());
  reply.headers.forEach((value, name) => res.setHeader(name, value));
  res.setHeader("Content-Length", body.length);
  res.writeHead(reply.status).end(body);
}

server.keepAliveTimeout = process.env.CRICKET_DISPOSABLE === "1" ? 180_000 : 65_000;
server.listen(port, "127.0.0.1");
function drain() {
  server.close(async () => {
    await Promise.all([closeWorkers(), closeCache(), closeDatabase()]);
  });
}
process.once("SIGINT", drain);
process.once("SIGTERM", drain);
