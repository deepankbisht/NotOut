import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {test} from "node:test";
import {issueSession, sessionLifetime, verifySession} from "../../lib/browser-session";
import {gameOrigin, publicOrigin} from "../../lib/game-origin";

test("a Wi-Fi preview permits its exact local name and port while preserving origin checks", () => {
  const host = "cricket-laptop.local:3000";
  const origin = "http://" + host;
  const same = new Headers({host, origin});
  assert.equal(gameOrigin(same, "http:", undefined), undefined);
  assert.equal(gameOrigin(same, "http:", undefined, origin)?.origin, origin);
  for (const other of ["other.local:3000", "cricket-laptop.local:3001", "cricket-laptop.local.example:3000"]) {
    assert.equal(gameOrigin(new Headers({host: other}), "http:", undefined, origin), undefined);
    assert.equal(gameOrigin(new Headers({host, origin: "http://" + other}), "http:", undefined, origin), undefined);
  }
  assert.equal(gameOrigin(same, "http:", publicOrigin("https://cricket.example"), origin), undefined);
});

test("production HTTP cookies stay on local previews and the configured host must match", () => {
  for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "192.168.1.3:3000"]) {
    assert.equal(gameOrigin(new Headers({host}), "http:", undefined)?.host, host);
  }
  assert.equal(gameOrigin(new Headers({host: "cricket.example"}), "http:", undefined), undefined);
  assert.equal(gameOrigin(new Headers({host: "cricket.example"}), "https:", undefined), undefined);
  const origin = publicOrigin("https://cricket.example");
  assert.equal(gameOrigin(new Headers({host: "elsewhere.example"}), "https:", origin), undefined);
  assert.equal(gameOrigin(new Headers({host: "cricket.example"}), "http:", origin)?.protocol, "https:");
  assert.throws(() => publicOrigin("http://cricket.example"));
  assert.throws(() => publicOrigin("https://cricket.example/draft"));
});

test("session proofs expire and are bound to their issuing key and cookie scope", () => {
  const key = randomBytes(32);
  const now = Date.parse("2026-12-17T00:00:00Z");
  const {id, cookie} = issueSession(key, "secure", now);
  assert.ok(!cookie.includes(id));
  assert.equal(verifySession(key, "secure", cookie, now), id);
  assert.equal(verifySession(key, "secure", cookie, now + sessionLifetime * 1000), undefined);
  assert.equal(verifySession(key, "local", cookie, now), undefined);
  assert.equal(verifySession(randomBytes(32), "secure", cookie, now), undefined);
  for (const value of [cookie + ".more", id, cookie.split(".")[0], "", cookie.replace(/\.\d+\./, ".9999999999.")]) {
    assert.equal(verifySession(key, "secure", value, now), undefined);
  }
});
