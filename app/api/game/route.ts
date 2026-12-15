import {randomUUID} from "node:crypto";
import {NextRequest, NextResponse} from "next/server";
import {getChallenge, validateLineup, type Lineup} from "../../../lib/draft";
import {findRun, rankings, saveRun} from "../../../lib/leaderboard";
import {simulateTournament} from "../../../lib/simulation";

export const runtime = "nodejs";
const cookieName = "cricket_browser";

function browserFor(request: NextRequest) {
  const cookie = request.cookies.get(cookieName)?.value;
  const existing = cookie && /^[a-f0-9-]{36}$/.test(cookie);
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
  const challenge = getChallenge();
  const body = await request.json().catch(() => null);
  if (!body || (body.mode !== "daily" && body.mode !== "solo" && body.mode !== "practice") || !isLineup(body.lineup)) {
    return respond({error: "Send a complete draft and select a game mode."}, 400, browser, request);
  }
  if (body.mode === "daily" && body.day !== challenge.day) {
    return respond({error: "A new daily draft is open.", challenge}, 409, browser, request);
  }

  const lineup = {...body.lineup, name: body.lineup.name.trim()};
  const error = validateLineup(lineup, body.mode, challenge.day);
  if (error) return respond({error}, 400, browser, request);

  if (body.mode !== "daily") return respond({result: simulateTournament(lineup, randomUUID())}, 200, browser, request);

  const existing = findRun(challenge.day, browser.id);
  if (existing) return respond({result: existing}, 200, browser, request);
  const result = simulateTournament(lineup, challenge.day);
  return respond({result: saveRun(challenge.day, browser.id, result)}, 200, browser, request);
}

function isLineup(value: unknown): value is Lineup {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<Lineup>;
  return Array.isArray(draft.ids) && draft.ids.length === 11
    && draft.ids.every((id) => typeof id === "string" && id.length < 40)
    && (draft.bowlingOrder === undefined || (Array.isArray(draft.bowlingOrder)
      && draft.bowlingOrder.length <= 11 && draft.bowlingOrder.every((id) => typeof id === "string" && id.length < 40)))
    && typeof draft.keeper === "string" && typeof draft.captain === "string"
    && typeof draft.name === "string" && draft.name.length <= 32
    && (draft.draft === undefined || isRollDraft(draft.draft));
}

function isRollDraft(draft: NonNullable<Lineup["draft"]>) {
  return draft && typeof draft.seed === "string" && draft.seed.length > 0 && draft.seed.length <= 40
    && Array.isArray(draft.picks) && draft.picks.length === 11
    && draft.picks.every((pick) => pick && Number.isInteger(pick.draw) && typeof pick.id === "string");
}
