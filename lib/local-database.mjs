import {existsSync} from "node:fs";
import {resolve} from "node:path";

// Keep the database and its WAL together on installs that predate the rename.
export function defaultDatabasePath(directory = ".local") {
  const current = resolve(/* turbopackIgnore: true */ directory, "notout.sqlite");
  const legacy = resolve(/* turbopackIgnore: true */ directory, "100xcricket.sqlite");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}
