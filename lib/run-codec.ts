import {promisify} from "node:util";
import {constants, gunzip, zstdCompressSync, zstdDecompress} from "node:zlib";

const legacy = promisify(gunzip);
const decompress = promisify(zstdDecompress);
const prefix = "zstd1:";
const maxBytes = 1024 * 1024;

// Compress in the simulation worker only. Keep larger runs as readable JSON
// so this service never stores a compressed value it cannot safely expand.
export function packRun(json: string) {
  if (Buffer.byteLength(json) > maxBytes) return undefined;
  const bytes = zstdCompressSync(json, {params: {
    [constants.ZSTD_c_compressionLevel]: 1,
    [constants.ZSTD_c_checksumFlag]: 1,
  }});
  return prefix + bytes.toString("base64");
}

export async function unpackRun(value: string) {
  const gzip = value.startsWith("gzip1:");
  if (!gzip && !value.startsWith(prefix)) return value;
  const bytes = Buffer.from(value.slice(prefix.length), "base64");
  const decode = gzip ? legacy : decompress;
  return (await decode(bytes, {maxOutputLength: maxBytes})).toString("utf8");
}
