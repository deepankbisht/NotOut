import {anonymous, ownSide} from "./team-name";
import {validRoomCode} from "./multiplayer";
import {isBowlingPlan} from "./bowling-plan";
import {battingPositions, isFormation, readChallengeXI, rerollLimit, type Lineup, type Mode, type RollDraft} from "./draft";

const maxBodyBytes = 8 * 1024;
const bodyDeadlineMs = 10_000;
const invalidSubmission = {status: 400, error: "Send a complete draft and select a game mode."} as const;
const oversizedSubmission = {status: 413, error: "The draft request is too large."} as const;

type GameSubmission = {mode: Mode; day?: string; lineup: Lineup; rival?: Lineup; draftCode?: string};
type SubmissionError = {status: 400 | 408 | 413 | 415; error: string};

export async function readBoundedJson(request: Request): Promise<{value: object} | SubmissionError> {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json") return {status: 415, error: "Send the draft as JSON."};
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return oversizedSubmission;
  if (!request.body) return invalidSubmission;

  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBodyBytes);
  let stalled = false;
  const timeout = setTimeout(() => {
    stalled = true;
    void reader.cancel().catch(() => {});
  }, bodyDeadlineMs);
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (stalled) return {status: 408, error: "Draft upload timed out. Please try again."};
      if (done) break;
      if (length + value.byteLength > buffer.length) {
        void reader.cancel().catch(() => {});
        return oversizedSubmission;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(buffer.subarray(0, length)));
    if (!value || typeof value !== "object") return invalidSubmission;
    return {value};
  } catch {
    return invalidSubmission;
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

export async function readGameSubmission(request: Request): Promise<GameSubmission | SubmissionError> {
  const input = await readBoundedJson(request);
  if ("status" in input) return input;
  const {day, mode, lineup: draft, challenge, draftCode} = input.value as Partial<GameSubmission> & {challenge?: unknown};
  if (mode !== "practice" && mode !== "solo" && mode !== "daily") return invalidSubmission;
  // Old clients may send a name. Only the post-result action can publish one.
  const lineup = parseLineup(draft, mode === "daily" ? anonymous : ownSide);
  if (!lineup) return invalidSubmission;
  if (challenge !== undefined) {
    if (mode !== "practice" || lineup.draft || typeof draftCode !== "string" || !validRoomCode.test(draftCode)) return invalidSubmission;
    const rival = readChallengeXI(challenge);
    if (!rival) return {status: 400, error: "This challenge XI is invalid. Ask for a new link."};
    return {mode, lineup, rival, draftCode};
  }
  return {mode, day: typeof day === "string" ? day : undefined, lineup};
}

function isPlayerId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length < 40;
}

function parseLineup(value: unknown, name: string): Lineup | undefined {
  if (!value || typeof value !== "object") return;
  const {ids, bowlingOrder, bowlingPlan, formation, captain, keeper, draft} = value as Partial<Lineup>;
  if (!Array.isArray(ids) || ids.length !== battingPositions.length || !ids.every(isPlayerId)
    || !isPlayerId(captain) || !isPlayerId(keeper)) return;
  if (formation !== undefined && !isFormation(formation)) return;
  if (bowlingPlan !== undefined && !isBowlingPlan(bowlingPlan)) return;
  if (bowlingOrder !== undefined && (!Array.isArray(bowlingOrder)
    || bowlingOrder.length > battingPositions.length || !bowlingOrder.every(isPlayerId))) return;

  let roll: RollDraft | undefined;
  if (draft !== undefined) {
    if (!draft || typeof draft.seed !== "string" || !draft.seed.length || draft.seed.length > 80
      || !Array.isArray(draft.picks) || draft.picks.length !== battingPositions.length
      || !draft.picks.every((pick) => pick && Number.isInteger(pick.draw) && pick.draw >= 0
        && pick.draw < battingPositions.length + rerollLimit && isPlayerId(pick.id))) return;
    roll = {seed: draft.seed, picks: draft.picks.map(({draw, id}) => ({draw, id}))};
  }
  return {ids, bowlingOrder, ...(formation && {formation}), ...(bowlingPlan && {bowlingPlan}), name, captain, keeper, draft: roll};
}
