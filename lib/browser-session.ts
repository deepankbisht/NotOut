import {createHash, createHmac, randomUUID, timingSafeEqual} from "node:crypto";

export const sessionLifetime = 365 * 24 * 60 * 60;
export const browserUUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// A leaderboard identifier is never itself a credential.
export function browserId(uuid: string) {
  return createHash("sha256").update(uuid).digest("hex");
}

function sign(key: Uint8Array, scope: string, payload: string) {
  return createHmac("sha256", key).update(scope + ":" + payload).digest("base64url");
}

// A draw belongs to one browser and mode. A share link must never grant a playable deck.
type UnrankedMode = "solo" | "practice";

export function issueDraw(key: Uint8Array, browser: string, mode: UnrankedMode) {
  const nonce = randomUUID();
  return nonce + "." + sign(key, "draw/" + mode + "/" + browser, nonce);
}

export function verifyDraw(key: Uint8Array, browser: string, mode: UnrankedMode, seed: string) {
  const [nonce, signature, extra] = seed.split(".");
  if (extra !== undefined || !browserUUID.test(nonce) || !/^[a-zA-Z0-9_-]{43}$/.test(signature ?? "")) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(sign(key, "draw/" + mode + "/" + browser, nonce)));
}

export function issueSession(key: Uint8Array, scope: string, now = Date.now()) {
  const uuid = randomUUID();
  const payload = uuid + "." + (Math.floor(now / 1000) + sessionLifetime);
  return {id: browserId(uuid), cookie: payload + "." + sign(key, scope, payload)};
}

export function verifySession(key: Uint8Array, scope: string, cookie: string, now = Date.now()) {
  const [uuid, expiry, signature, extra] = cookie.split(".");
  if (extra !== undefined || !browserUUID.test(uuid) || !/^\d{10}$/.test(expiry)
    || !/^[a-zA-Z0-9_-]{43}$/.test(signature) || Number(expiry) <= now / 1000) return;
  const expected = sign(key, scope, uuid + "." + expiry);
  if (timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return browserId(uuid);
}
