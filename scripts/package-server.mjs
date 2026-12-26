import {access, cp, readdir, unlink} from "node:fs/promises";
import {join} from "node:path";

const root = ".next/standalone";
await access(join(root, "server.js"));
// Ship static application assets with the standalone server. The icon is built by Next.
await cp(".next/static", join(root, ".next/static"), {recursive: true});
await cp("public/images", join(root, "public/images"), {recursive: true});
await cp("generated/simulation.cjs", join(root, "generated/simulation.cjs"));
await cp("generated/api.cjs", join(root, "generated/api.cjs"));
for (const file of ["start.mjs", "capacity.mjs", "inbox.mjs", "checks.mjs", "monitor.mjs", "backup.sh", "restore.sh"]) {
  await cp(join("ops", file), join(root, "ops", file));
}
for (const entry of await readdir(root)) {
  if (/^\.env($|\.)/.test(entry)) await unlink(join(root, entry));
}
for (const entry of await readdir(root, {recursive: true})) {
  if (/(^|[\\/])((\.local|reports|\.git)([\\/]|$)|(AGENTS\.md|\.env(\..*)?|.*\.(key|pem|sqlite3?(-.*)?))$)/i.test(entry)) {
    throw new Error("Unexpected local file in the standalone output: " + entry);
  }
}
await access(join(root, "data/ipl-season-players.json"));
for (let year = 2008; year <= 2026; year++) await access(join(root, "data/ipl-scorecards", year + ".json"));
