import {resolve} from "node:path";
import {parseArgs} from "node:util";

const {values} = parseArgs({options: {
  hostname: {type: "string", short: "H"},
  port: {type: "string", short: "p"},
}});

// Next's standalone entrypoint changes cwd. Keep the same persistent database as development.
process.env.CRICKET_DB_PATH = resolve(process.env.CRICKET_DB_PATH || ".local/100xcricket.sqlite");
process.env.HOSTNAME = values.hostname || process.env.HOST || "127.0.0.1";
process.env.PORT = values.port || process.env.PORT || "3000";
await import("../.next/standalone/server.js");
