import {resolve} from "node:path";
import {parseArgs} from "node:util";

const {values} = parseArgs({options: {
  hostname: {type: "string", short: "H"},
  port: {type: "string", short: "p"},
  wifi: {type: "boolean"},
}});

// Next's standalone entrypoint changes cwd. Keep the same persistent database as development.
process.env.CRICKET_DB_PATH = resolve(process.env.CRICKET_DB_PATH || ".local/100xcricket.sqlite");
process.env.HOSTNAME = values.hostname || process.env.HOST || "127.0.0.1";
process.env.PORT = values.port || process.env.PORT || "3000";
delete process.env.CRICKET_WIFI_ORIGIN;
delete process.env.CRICKET_WIFI_SHARE;
const wifi = values.wifi ? await import("./wifi.mjs") : undefined;
let targets;
if (wifi) {
  if (process.env.HOSTNAME !== "127.0.0.1") throw new Error("Wi-Fi sharing requires the local preview.");
  targets = wifi.wifiTargets();
  process.env.CRICKET_WIFI_SHARE = "http://" + targets.network.address + ":" + process.env.PORT;
  const origin = wifi.localWifiOrigin(Number(process.env.PORT));
  if (origin) process.env.CRICKET_WIFI_ORIGIN = origin;
}
await import("../.next/standalone/server.js");
if (wifi) await wifi.shareWifi(Number(process.env.PORT), targets);
