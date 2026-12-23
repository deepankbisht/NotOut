// Local preview and tests use their own loopback-only services, never an existing database URL.
import {spawn, execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {once} from "node:events";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {Client} from "pg";
import {createClient} from "@redis/client";
import {stackSettings} from "./stack-settings.mjs";
import {defaultDatabasePath} from "../lib/local-database.mjs";

const [mode, size] = process.argv.slice(2);
const preview = mode === "preview" || mode === "wifi";
if (!preview && !["test", "load"].includes(mode)) throw new Error("Choose preview, wifi, test or load");
if (mode === "load" && !["1000","10000"].includes(size)) throw new Error("Choose 1000 or 10000 users");
const host = "127.0.0.1";
const redisBinary = process.env.REDIS_SERVER || "redis-server";
for (const program of ["initdb","pg_ctl",redisBinary, ...(mode === "test" ? ["pg_dump","pg_restore"] : [])]) {
  execFileSync(program, ["--version"], {stdio: "ignore"});
}
const folder = preview ? resolve(".local/stack") : mkdtempSync(join(tmpdir(), "cricket-test-"));
const pgdata = join(folder, "pg");
const credentials = join(folder, "passwords");
const credential = () => randomBytes(32).toString("hex");
mkdirSync(folder, {recursive: true, mode: 0o700});
if (!existsSync(credentials)) writeFileSync(credentials, [credential(), credential(), credential()].join("\n"),
  {flag: "wx", mode: 0o600});
const [admin, password, secret] = readFileSync(credentials, "utf8").trim().split("\n");
if (![admin,password,secret].every((value) => /^[a-f0-9]{64}$/.test(value))) throw new Error("Invalid local credentials");
const services = [];
async function port() {
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const {port} = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}
async function run(args, env) {
  const child = spawn(process.execPath, args, {env, stdio: "inherit"});
  let stopping = false;
  const stop = () => {
    stopping = true;
    child.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const [code, signal] = await once(child, "exit");
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  // Next handles Ctrl+C and SIGTERM itself and returns the corresponding shell status.
  if (stopping && args[0] === "scripts/start.mjs" &&
    (signal === "SIGINT" || signal === "SIGTERM" || code === 130 || code === 143)) return;
  if (code !== 0) throw new Error("Local command failed");
}

let postgresStarted = false;
try {
  const pgPort = await port();
  if (!existsSync(join(pgdata, "PG_VERSION"))) {
    execFileSync("initdb", ["-D", pgdata, "-U", "local_admin", "-A", "scram-sha-256",
      "--pwfile=" + credentials, "--encoding=UTF8", "--locale=C"], {stdio: ["ignore","ignore","inherit"]});
  }
  execFileSync("pg_ctl", ["-D", pgdata, "-l", join(folder, "postgres.log"), "-o",
    "-h 127.0.0.1 -p " + pgPort + " -c unix_socket_directories= -c shared_buffers=64MB", "-w", "start"]);
  postgresStarted = true;
  const owner = new Client({host, port: pgPort, database: "postgres", user: "local_admin", password: admin});
  const runtimePassword = credential();
  const operatorPassword = credential();
  await owner.connect();
  try {
    if (!(await owner.query("SELECT 1 FROM pg_roles WHERE rolname='cricket_app'")).rowCount) {
      await owner.query("CREATE ROLE cricket_app LOGIN PASSWORD '" + password + "'");
    }
    if (!(await owner.query("SELECT 1 FROM pg_database WHERE datname='cricket'")).rowCount) {
      await owner.query("CREATE DATABASE cricket OWNER cricket_app");
    }
    if (!preview) {
      if (mode === "test") await owner.query("CREATE DATABASE cricket_restore OWNER cricket_app");
      await owner.query("CREATE ROLE cricket_runtime LOGIN PASSWORD '" + runtimePassword + "'");
      await owner.query("CREATE ROLE cricket_backup NOLOGIN");
      if (mode === "test") await owner.query("CREATE ROLE cricket_operator LOGIN PASSWORD '" + operatorPassword + "'");
    }
  } finally { await owner.end(); }
  const redisPort = await port();
  const redis = spawn(redisBinary, ["-"], {cwd: folder, stdio: ["pipe", "ignore", "inherit"]});
  services.push(redis);
  redis.stdin.end(["bind " + host, "port " + redisPort, "requirepass " + secret, "save \"\"",
    "appendonly no", "maxmemory 128mb", "maxmemory-policy noeviction", ""].join("\n"));
  const cache = "redis://:" + secret + "@" + host + ":" + redisPort;
  const probe = createClient({url: cache, socket: {reconnectStrategy: (attempt) => attempt < 30 ? 100 : false}});
  probe.on("error", () => {});
  await probe.connect();
  await probe.ping();
  probe.destroy();
  const env = {...process.env,
    CRICKET_DATABASE_URL: "postgresql://cricket_app:" + password + "@" + host + ":" + pgPort + "/cricket",
    CRICKET_REDIS_URL: cache, CRICKET_NAMESPACE: "local",
    ...stackSettings(mode, process.env)};
  const source = defaultDatabasePath();
  if (mode !== "test") {
    await run(["--import","tsx","scripts/migrate.ts", ...(preview && existsSync(source) ? ["--sqlite",source] : [])], env);
  }
  if (preview) {
    await run(["scripts/start.mjs","--hostname",host,"--port","3000", ...(mode === "wifi" ? ["--wifi"] : [])], env);
  } else {
    if (mode === "test") await run(["--import","tsx","--test","tests/scale.test.ts"], {...env,
      CRICKET_OPERATOR_DATABASE_URL: "postgresql://cricket_operator:" + operatorPassword + "@" + host + ":" + pgPort + "/cricket",
    });
    // The schema owner migrates the database. Web traffic only gets runtime privileges.
    const schema = new Client({connectionString: env.CRICKET_DATABASE_URL});
    await schema.connect();
    try { await schema.query(readFileSync("ops/grants.sql", "utf8")); }
    finally { await schema.end(); }
    env.CRICKET_DATABASE_URL = "postgresql://cricket_runtime:" + runtimePassword + "@" + host + ":" + pgPort + "/cricket";
  }
  if (mode === "test") {
    if (process.env.CRICKET_TEST_OPS === "1") await run(["--import","tsx","--test","tests/proxy.test.ts"], env);
    await run(["node_modules/@playwright/test/cli.js","test","--project=integration","--project=load"], env);
  } else if (mode === "load") {
    await run(["--import","tsx","scripts/load.ts",size], env);
  }
} finally {
  for (const child of services) {
    if (child.exitCode === null && !child.signalCode) {
      child.kill("SIGTERM");
      await Promise.race([once(child,"exit"), sleep(1500)]);
    }
  }
  if (postgresStarted) execFileSync("pg_ctl", ["-D", pgdata, "-m", "fast", "-w", "stop"]);
  if (!preview) rmSync(folder, {recursive: true, force: true});
}
