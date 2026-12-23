import {promisify} from "node:util";
import {constants, gunzip, zstdCompressSync, zstdDecompress} from "node:zlib";

const legacy = promisify(gunzip);
const decompress = promisify(zstdDecompress);
const prefix = "zstd2:";
const envelope = '{"result":';
const maxBytes = 1024 * 1024;

// Compress in the simulation worker only. Keep larger runs as readable JSON
// so this service never stores a compressed value it cannot safely expand.
export function packRun(json: string) {
  const body = envelope + json + "}";
  if (Buffer.byteLength(body) > maxBytes) return undefined;
  const bytes = zstdCompressSync(body, {params: {
    [constants.ZSTD_c_compressionLevel]: 1,
    [constants.ZSTD_c_checksumFlag]: 1,
  }});
  return prefix + bytes.toString("base64");
}

// Only use a fresh, server-generated envelope when the browser explicitly accepts it.
export function packedResponse(packed: string | undefined, accepted: string | null) {
  if (!packed?.startsWith(prefix) || !accepted?.split(",").some(token => token.trim().toLowerCase() === "zstd")) return;
  return Buffer.from(packed.slice(prefix.length), "base64");
}

export async function unpackRun(value: string) {
  const gzip = value.startsWith("gzip1:");
  const wrapped = value.startsWith(prefix);
  if (!gzip && !wrapped && !value.startsWith("zstd1:")) return value;
  const bytes = Buffer.from(value.slice(prefix.length), "base64");
  const decode = gzip ? legacy : decompress;
  const text = (await decode(bytes, {maxOutputLength: maxBytes})).toString("utf8");
  if (!wrapped) return text;
  if (!text.startsWith(envelope) || !text.endsWith("}")) throw new Error("Invalid saved result");
  return text.slice(envelope.length, -1);
}
