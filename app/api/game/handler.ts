import {randomUUID} from "node:crypto";
import {NextRequest, NextResponse} from "next/server";
import {browserUUID, issueSession, sessionLifetime, verifySession} from "../../../lib/browser-session";
import {getChallenge, validateLineup} from "../../../lib/draft";
import {gameOrigin, publicOrigin} from "../../../lib/game-origin";
import {readGameSubmission} from "../../../lib/game-submission";
import {store, reserve} from "../../../lib/game-store";
import {packedResponse} from "../../../lib/run-codec";
import {serviceFailure} from "../../../lib/service-failure";
import {dailySubmission, QueueFull, runTournament, withCapacity} from "../../../lib/workers";

const localCookie = "cricket_browser";
const secureCookie = "__Host-cricket_browser";

export function requestOrigin(request: NextRequest) {
  return gameOrigin(request.headers, request.nextUrl.protocol, publicOrigin(process.env.CRICKET_ORIGIN),
    process.env.CRICKET_WIFI_ORIGIN);
}

export async function browserFor(request: NextRequest, origin: URL) {
  const secure = origin.protocol === "https:";
  const name = secure ? secureCookie : localCookie;
  // Browser cookies are scoped to the host, even if the server restarts on a different port.
  const scope = origin.hostname + "/" + name;
  const token = request.cookies.get(name)?.value;
  const key = await store.sessionKey();
  const existing = token && verifySession(key, scope, token);
  if (existing) return {id: existing, isNew: false, secure, name, cookie: undefined};
  const session = issueSession(key, scope);
  const legacy = request.cookies.get(localCookie)?.value;
  const migrated = (!secure || !token) && legacy && browserUUID.test(legacy) && await store.claimLegacyBrowser(legacy, session.id);
  return {...session, isNew: !migrated, secure, name};
}

export function respond(payload: object, status: number, browser?: Awaited<ReturnType<typeof browserFor>>, result?: string | null, compressed?: Uint8Array<ArrayBuffer>) {
  // Workers serialize the large scorecard once. Only server-generated JSON enters this response.
  const metadata = JSON.stringify(payload);
  const body = compressed ?? (result === undefined ? metadata :
    metadata.slice(0, -1) + (metadata.length > 2 ? "," : "") + '"result":' + (result ?? "null") + "}");
  const response = new NextResponse(body, {status, headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store", "Vary": "Origin, Sec-Fetch-Site, Cookie, Accept-Encoding",
    ...(compressed && {"Content-Encoding": "zstd"}),
  }});
  if (browser?.cookie) {
    response.cookies.set(browser.name, browser.cookie, {
      httpOnly: true, sameSite: "lax", secure: browser.secure, maxAge: sessionLifetime, path: "/",
    });
  }
  return response;
}

export async function GET(request: NextRequest) {
  try {
    const origin = requestOrigin(request);
    if (!origin) return respond({error: "Open the game on this site."}, 403);
    const challenge = getChallenge();
    const view = request.nextUrl.searchParams.get("rankings");
    if (view !== null && view !== "mine" && view !== "all" && view !== "daily" && view !== "previous") {
      return respond({error: "Unknown leaderboard."}, 400);
    }
    const browser = await browserFor(request, origin);
    if (view === "mine") {
      return respond({challenge, ...await store.positions(challenge.day, browser.id)}, 200, browser);
    }
    if (view) {
      const preview = request.nextUrl.searchParams.get("preview") === "1";
      const board = await store.rankings(challenge.day, browser.id, view, preview);
      return respond({challenge, ...board}, 200, browser.isNew ? undefined : browser);
    }
    return respond({challenge}, 200, browser, browser.isNew ? null : await store.findRun(challenge.day, browser.id));
  } catch (error) {
    console.error(serviceFailure("game-read", error));
    return respond({error: "Game data is temporarily unavailable."}, 503);
  }
}

export async function submitGame(request: NextRequest, acceptedEncoding: string | null) {
  try {
    const origin = requestOrigin(request);
    if (!origin) return respond({error: "Open the game on this site."}, 403);
    const submission = await readGameSubmission(request);
    if ("status" in submission) return respond({error: submission.error}, submission.status);
    const {mode, day, lineup, rival} = submission;
    const challenge = getChallenge();
    if (mode === "daily" && day !== challenge.day) {
      return respond({error: "A new daily draft is open.", challenge}, 409);
    }
    const error = validateLineup(lineup, mode, challenge.day);
    if (error) return respond({error}, 400);
    const browser = await browserFor(request, origin);
    if (mode === "daily" && browser.isNew) {
      return respond({error: "Enable cookies and reopen Daily Draft before locking your XI.", sessionRequired: true},
        409, browser);
    }
    const simulate = async () => {
      const existing = mode === "daily" && await store.findRun(challenge.day, browser.id);
      if (existing) return {json: existing};
      const wait = await reserve(browser.id);
      if (wait) return {wait};
      const result = await runTournament({lineup, rival, seed: mode === "daily" ? challenge.day : randomUUID(),
        compact: mode === "daily" && Boolean(process.env.CRICKET_DATABASE_URL) && process.env.CRICKET_COMPACT_RUNS === "1"});
      const json = mode === "daily" ? await store.saveRun(challenge.day, browser.id, result) : result.json;
      // A competing replica may have won this browser's Daily lock with a different XI.
      return {json, packed: json === result.json ? result.packed : undefined};
    };
    const outcome = mode === "daily" ? await dailySubmission(challenge.day, browser.id, simulate)
      : await withCapacity(simulate);
    if (outcome.wait !== undefined) {
      const limited = respond({error: `Please wait ${outcome.wait}s before starting another tournament.`}, 429, browser);
      limited.headers.set("Retry-After", String(outcome.wait));
      return limited;
    }
    // Each HTTP caller needs its own response stream and cookie headers.
    const body = packedResponse("packed" in outcome ? outcome.packed : undefined, acceptedEncoding);
    return respond({}, 200, browser, outcome.json, body);
  } catch (error) {
    if (error instanceof QueueFull) {
      const busy = respond({error: "All simulators are busy. Try again shortly."}, 503);
      busy.headers.set("Retry-After", "3");
      return busy;
    }
    console.error(serviceFailure("submission", error));
    return respond({error: "Couldn’t finish your tournament. Your picks are safe. Try again shortly."}, 503);
  }
}
