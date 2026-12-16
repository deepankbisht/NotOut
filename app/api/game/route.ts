import {randomUUID} from "node:crypto";
import {NextRequest, NextResponse} from "next/server";
import {getChallenge, validateLineup} from "../../../lib/draft";
import {readGameSubmission} from "../../../lib/game-submission";
import {findRun, rankings, saveRun} from "../../../lib/leaderboard";
import {simulateTournament} from "../../../lib/simulation";

export const runtime = "nodejs";
const cookieName = "cricket_browser";
const browserToken = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function browserFor(request: NextRequest) {
  const cookie = request.cookies.get(cookieName)?.value;
  const existing = cookie && browserToken.test(cookie);
  return {id: existing ? cookie : randomUUID(), isNew: !existing};
}

function respond(
  payload: object, status: number, browser: ReturnType<typeof browserFor>, request: NextRequest,
) {
  const response = NextResponse.json(payload, {status, headers: {"Cache-Control": "no-store"}});
  if (browser.isNew) {
    response.cookies.set(cookieName, browser.id, {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
      maxAge: 60 * 60 * 24 * 365, path: "/",
    });
  }
  return response;
}

export function GET(request: NextRequest) {
  const browser = browserFor(request);
  const challenge = getChallenge();
  const view = request.nextUrl.searchParams.get("rankings");
  const payload = view === "daily" || view === "all" || view === "previous"
    ? {challenge, rankings: rankings(challenge.day, browser.id, view)}
    : {challenge, result: findRun(challenge.day, browser.id)};
  return respond(payload, 200, browser, request);
}

export async function POST(request: NextRequest) {
  const browser = browserFor(request);
  const submission = await readGameSubmission(request);
  if ("status" in submission) return respond({error: submission.error}, submission.status, browser, request);
  const {mode, day, lineup} = submission;
  const challenge = getChallenge();
  if (mode === "daily" && day !== challenge.day) {
    return respond({error: "A new daily draft is open.", challenge}, 409, browser, request);
  }

  const error = validateLineup(lineup, mode, challenge.day);
  if (error) return respond({error}, 400, browser, request);

  if (mode !== "daily") return respond({result: simulateTournament(lineup, randomUUID())}, 200, browser, request);

  const existing = findRun(challenge.day, browser.id);
  if (existing) return respond({result: existing}, 200, browser, request);
  const result = simulateTournament(lineup, challenge.day);
  return respond({result: saveRun(challenge.day, browser.id, result)}, 200, browser, request);
}
