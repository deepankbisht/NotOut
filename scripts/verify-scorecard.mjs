import {createHash} from "node:crypto";
import {zstdDecompressSync} from "node:zlib";

// Keep a single client event loop from blocking all 10,000 sockets during JSON verification.
// The load timer includes queueing, decoding, validation and hashing on these client threads.
export default function verify({wire, packed, name, captain}) {
  const bytes = packed ? zstdDecompressSync(wire, {maxOutputLength: 1024 * 1024}) : Buffer.from(wire);
  const result = JSON.parse(bytes.toString()).result;
  if (result?.name !== name || result.lineup.captain !== captain ||
      result.matches.length < 14 || result.matches.length > 16 ||
      result.matches.some(match => match.stats.length !== 11 || match.opponentStats?.length !== 11)) {
    throw new Error("Scorecard mismatch");
  }
  return createHash("sha256").update(bytes).digest("hex");
}
