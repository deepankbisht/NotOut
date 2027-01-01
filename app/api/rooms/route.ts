import {randomBytes, randomInt, scrypt, timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import type {NextRequest} from "next/server";
import {browserFor, requestOrigin, respond} from "../game/handler";
import {readBoundedJson} from "../../../lib/game-submission";
import {localRoom, saveLocalRoom} from "../../../lib/leaderboard";
import {reserveRoomAction, sharedRoom, saveSharedRoom} from "../../../lib/shared-cache";
import {simulationLimiter} from "../../../lib/simulation-limit";
import {QueueFull, runTournament, withCapacity} from "../../../lib/workers";
import {changeRoom, newFriendDraft, newRoom, roomView, RoomError, type Room} from "../../../lib/room-engine";
import {roomSizes, validRoomCode} from "../../../lib/multiplayer";
import type {Lineup} from "../../../lib/draft";

export const runtime = "nodejs";

const scaled = Boolean(process.env.CRICKET_DATABASE_URL);
const read = scaled ? sharedRoom : localRoom;
const save = scaled ? saveSharedRoom : saveLocalRoom;
const entryLimit = simulationLimiter(600,20);
const writeLimit = simulationLimiter(12000,100);
const derive = promisify(scrypt);
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function password(value: unknown, existing?: string) {
  if (!existing && (value === undefined || value === "")) return;
  if (typeof value !== "string" || value.length < 4 || value.length > 64) {
    throw new RoomError(existing ? "Enter the room password." : "Use 4–64 characters for the password.", existing ? 403 : 400);
  }
  const [salt, hash] = existing ? existing.split(".") : [randomBytes(16).toString("hex")];
  const key = await derive(value, salt, 32) as Buffer;
  if (existing && !timingSafeEqual(Buffer.from(hash, "hex"), key)) throw new RoomError("Incorrect room password.", 403);
  return salt + "." + key.toString("hex");
}

async function duel(lineup: Lineup, rival: Lineup, seed: string) {
  const result = await runTournament({lineup, rival, seed});
  return JSON.parse(result.json);
}

async function requestRoom(request: NextRequest, write: boolean) {
  const origin = requestOrigin(request);
  if (!origin) return respond({error:"Open multiplayer on this site."}, 403);
  const browser = await browserFor(request, origin);
  const reply = (payload: object, status = 200) => respond(payload, status, browser);
  try {
    const query = request.nextUrl.searchParams;
    const data = write ? await readBoundedJson(request) : {value: {code:query.get("code")}};
    if ("status" in data) return reply({error:data.error}, data.status);
    const input = data.value as Record<string, unknown>;
    if (write) {
      const personal = input.action === "beginChallenge";
      const entry = personal || input.action === "create" || input.action === "join";
      const wait = scaled ? await reserveRoomAction(browser.id, entry) : (entry ? entryLimit : writeLimit)(browser.id);
      if (wait) return reply({error:"Too many actions. Try again in " + wait + " seconds."}, 429);
      if (personal || input.action === "create") {
        const hash = personal ? undefined : await password(input.password);
        for (let i = 0; i < 4; i++) {
          const code = Array.from({length:7}, () => letters[randomInt(letters.length)]).join("");
          const room = personal ? newFriendDraft(code,browser.id,input.formation) : newRoom(code, browser.id, input, hash);
          if (await save(code, null, JSON.stringify(room), room.expires)) return reply({room:roomView(room,0)}, 201);
        }
        throw new RoomError("Couldn’t allocate a room. Try again.", 503);
      }
    }
    const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
    if (!validRoomCode.test(code)) return reply({error:"Enter a seven-character room code."}, 400);
    let checkedPassword: string | undefined;
    // Everyone may join or confirm simultaneously. Each lost compare-and-set
    // can advance a different seat, so allow one attempt per possible seat.
    for (let attempt = 0; attempt < Math.max(...roomSizes); attempt++) {
      const snapshot = await read(code);
      if (!snapshot) return reply({error:"Room not found or expired."}, 404);
      const room = JSON.parse(snapshot) as Room;
      if (!room.members.length || room.expires <= Date.now()) return reply({error:"This room is closed."}, 410);
      const me = room.members.indexOf(browser.id);
      if (!write) {
        if (me < 0) return reply({error:"Join this room to play.", locked:room.locked}, 403);
        if (query.get("since") === String(room.revision)) return reply({unchanged:true});
        return reply({room:roomView(room,me)});
      }
      if (input.action === "join") {
        if (me >= 0) return reply({room:roomView(room,me)});
        if (room.passwordHash && checkedPassword !== room.passwordHash) checkedPassword = await password(input.password, room.passwordHash);
      } else {
        if (me < 0) return reply({error:"Join this room first."}, 403);
        // Accept concurrent edits from other captains, never an older edit
        // from this seat. A pick or re-roll needs the exact draw on screen.
        const {action, revision} = input;
        const independent = (action === "ready" || action === "unready") && room.phase === "lobby"
          || action === "confirm" && room.phase === "confirm";
        const minimum = independent ? room.seats[me].setupRevision ?? 1 : room.revision;
        if (typeof revision !== "number" || !Number.isInteger(revision) || revision < minimum || revision > room.revision) {
          return reply({error:"The room changed. Check the latest turn.",room:roomView(room,me)}, 409);
        }
      }
      await withCapacity(() => changeRoom(room, me, input, duel, browser.id));
      if (!room.members.length) room.expires = Date.now() + 1000;
      if (await save(code, snapshot, JSON.stringify(room), room.expires)) {
        if (input.action === "leave") return reply({left:true});
        return reply({room:roomView(room, room.members.indexOf(browser.id))});
      }
    }
    return reply({error:"The room changed. Please try again."},409);
  } catch (error) {
    if (error instanceof RoomError) return reply({error:error.message}, error.status);
    throw error;
  }
}

async function handle(request: NextRequest, write: boolean) {
  try { return await requestRoom(request, write); }
  catch (error) {
    return respond({error:error instanceof QueueFull ? "Simulators are busy. Try again shortly." : "Room unavailable. Please retry."},503);
  }
}

export function GET(request: NextRequest) { return handle(request,false); }
export function POST(request: NextRequest) { return handle(request,true); }
