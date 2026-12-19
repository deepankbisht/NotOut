import {promisify} from "node:util";
import {gzipSync, gunzip} from "node:zlib";

const decompress = promisify(gunzip);
const prefix = "gzip1:";
const maxBytes = 1024 * 1024;

// Compress in the simulation worker only. Keep larger runs as readable JSON
// so this service never stores a compressed value it cannot safely expand.
export function packRun(json: string) {
  if (Buffer.byteLength(json) > maxBytes) return undefined;
  return prefix + gzipSync(json, {level: 1}).toString("base64");
}

export async function unpackRun(value: string) {
  if (!value.startsWith(prefix)) return value;
  const bytes = Buffer.from(value.slice(prefix.length), "base64");
  return (await decompress(bytes, {maxOutputLength: maxBytes})).toString("utf8");
}
