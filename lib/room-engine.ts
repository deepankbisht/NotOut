import {randomUUID} from "node:crypto";
import {battingPositions, canBowl, defaultBowlingOrder, isFormation, maxOverseas, playersById, playsAt, randomFor,
  rerollLimit, roleCounts, roomCompletion, shuffle, squads, validateLineup, type Lineup, type Player} from "./draft";
import {minimumBowlingOptions} from "./rules";
import {isBowlingPlan} from "./bowling-plan";
import {roomLifetime, roomSizes, roundName, turnSeconds, type RoomState, type RoomView, type Seat} from "./multiplayer";
import type {RunResult} from "./simulation";

export interface Room extends RoomState {
  members: string[];
  seed: string;
  passwordHash?: string;
  reserves: string[][];
  drawn: string[];
  seen: string[][];
}

type Input = Record<string, unknown>;
type Duel = (a: Lineup, b: Lineup, seed: string) => Promise<RunResult>;
export class RoomError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
function check(condition: unknown, error: string, status = 400): asserts condition {
  if (!condition) throw new RoomError(error, status);
}

function seat(name: unknown, setupRevision = 1): Seat {
  check(typeof name === "string" && name.trim().length <= 24 && /[\p{L}\p{N}]/u.test(name) &&
    !/[\p{Bidi_Control}\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name), "Use a team name of 1–24 characters.");
  return {lineup:{name:name.trim(), ids:battingPositions.map(() => ""), keeper:"", captain:""},
    ready:false, setupRevision, confirmed:false, rerolls:rerollLimit};
}

function nameTaken(room: Room, name: string) {
  return room.seats.some(s => s.lineup.name.toLowerCase() === name.toLowerCase());
}

export function newRoom(code: string, browser: string, data: Input, passwordHash?: string): Room {
  const size = roomSizes.find(n => n === data.size);
  const seconds = turnSeconds.find(n => n === data.seconds);
  check(size && seconds && typeof data.blind === "boolean", "Choose a valid tournament, difficulty and pace.");
  return {code, size, seconds, blind:data.blind, locked:Boolean(passwordHash), passwordHash,
    expires:Date.now() + roomLifetime, phase:"lobby", members:[browser], seats:[seat(data.name)],
    turn:0, turnAt:0, revision:1, seed:randomUUID(), reserves:[], drawn:[], seen:[], fixtures:[]};
}

export function roomView(room: Room, me: number): RoomView {
  const {members, seed, passwordHash, drawn, reserves, seen, ...state} = room;
  check(me >= 0 && me < members.length, "Join this room to play.", 403);
  return {...state, me, now:Date.now()};
}

const players = (ids: string[]) => ids.map(id => playersById.get(id));
const person = (id: string) => playersById.get(id)!.person;
const idsOf = (xi: Player[]) => xi.map(p => p.id);

// Keep a possible finish for every XI without sharing players. Rebuild these
// provisional lineups around a drawn squad so participants can claim its players
// without stranding a rival who needs a keeper or a rare batting slot.
function unavailable(room: Room, index: number) {
  const ids = room.reserves.flatMap((xi, i) => i === index ? [] : xi);
  return new Set(ids.map(person));
}

function reserveXI(room: Room, index: number, avoid: Player[] = []) {
  const blocked = unavailable(room, index);
  for (const p of avoid) blocked.add(p.person);
  const {lineup, cpu} = room.seats[index];
  const random = randomFor(room.seed + "/cpu/" + index);
  const solve = roomCompletion(blocked, lineup.formation,
    cpu ? p => (p.rating?.overall ?? 0) + random() * 25 : undefined);
  const xi = solve(players(lineup.ids));
  if (xi) room.reserves[index] = idsOf(xi);
  return Boolean(xi);
}

function start(room: Room) {
  check(room.members.length >= 2 && room.seats.every(s => s.ready), "At least two players must join and everyone must be ready.");
  while (room.seats.length < room.size) {
    let name = "CPU XI " + (room.seats.length + 1);
    while (nameTaken(room, name)) name += "·";
    room.seats.push({...seat(name), cpu:true, ready:true});
  }
  const order = room.seats.map((_, i) => i).sort((a,b) => Number(!!room.seats[b].lineup.formation) - Number(!!room.seats[a].lineup.formation));
  for (const i of order) check(reserveXI(room, i), "These formations can’t all be filled. Try a more flexible XI.");
  room.phase = "draft";
  room.turnAt = Date.now();
}

function draw(room: Room, index: number) {
  const {lineup} = room.seats[index];
  const slots = players(lineup.ids);
  const taken = new Set(room.seats.flatMap(s => s.lineup.ids.filter(Boolean).map(person)));
  const picked = slots.filter(p=>p!==undefined);
  const filled = roleCounts(picked);
  const domesticOnly = picked.filter(p=>p.overseas).length >= maxOverseas;
  const needsBowler = minimumBowlingOptions - picked.filter(canBowl).length;
  const seen = room.seen[index] ??= [];
  const random = randomFor([room.seed,"draw",index,picked.length,room.drawn.length].join("/"));
  // Prefer fresh squads. Revisit earlier turns only if none of the unseen
  // squads can fill a rare remaining slot. Never repeat in the same turn.
  const order = shuffle(squads, random).sort((a,b) => Number(seen.includes(a.id)) - Number(seen.includes(b.id)));
  for (const squad of order) {
    if (room.drawn.includes(squad.id)) continue;
    const candidates = squad.players.filter(p => p.matches && !taken.has(p.person) && !(domesticOnly && p.overseas)
      && (!lineup.formation || filled[p.role] < lineup.formation[p.role])
      && Math.max(0, needsBowler - Number(canBowl(p))) + Number(!filled.WK && p.role !== "WK") <= slots.length - picked.length - 1
      && battingPositions.some(pos => !slots[pos-1] && playsAt(p,pos)));
    if (!candidates.length) continue;
    const offered = new Set(candidates.map(p => p.person));
    room.reserves.forEach((xi, i) => {
      if (i !== index && xi.some(id => offered.has(person(id)))) reserveXI(room, i, candidates);
    });
    const blocked = unavailable(room, index);
    const solve = roomCompletion(blocked, lineup.formation);
    const options: Record<string, number[]> = {};
    for (const p of candidates) {
      if (blocked.has(p.person)) continue;
      const legal = battingPositions.filter(pos => {
        if (slots[pos-1] || !playsAt(p,pos)) return false;
        const next = slots.slice();
        next[pos-1] = p;
        return !!solve(next);
      });
      if (legal.length) options[p.id] = legal;
    }
    if (!Object.keys(options).length) continue;
    room.squad = squad.id;
    room.drawn.push(squad.id);
    seen.push(squad.id);
    room.options = options;
    return;
  }
  throw new RoomError("No other squad fits. Keep your current pick.");
}

function pick(room: Room, index: number, data: Input) {
  const {id, position} = data;
  check(typeof id === "string" && typeof position === "number" && room.options &&
    Object.hasOwn(room.options, id) && room.options[id].includes(position), "Choose an available player and batting slot.");
  const {lineup} = room.seats[index];
  lineup.ids[position - 1] = id;
  room.lastPick = {team:index,id,position};
  if (!lineup.keeper && playersById.get(id)?.role === "WK") lineup.keeper = id;
  check(reserveXI(room, index), "This pick would leave an incomplete XI.");
  delete room.squad;
  delete room.options;
  room.drawn = [];
  room.turn = (index + 1) % room.members.length;
  room.turnAt = Date.now();
  if (room.turn || !lineup.ids.every(Boolean)) return;
  room.phase = "confirm";
  for (const [i, s] of room.seats.entries()) {
    if (s.cpu) {
      s.lineup.ids = room.reserves[i];
      const xi = players(s.lineup.ids) as Player[];
      s.lineup.keeper = xi.find(p => p.role === "WK")!.id;
      s.lineup.captain = xi.slice().sort((a,b) => b.rating!.overall - a.rating!.overall)[0].id;
      s.confirmed = true;
    }
    const xi = players(s.lineup.ids) as Player[];
    s.lineup.bowlingOrder = idsOf(defaultBowlingOrder(xi.filter(canBowl)));
  }
  room.reserves = [];
}

function confirm(s: Seat, data: Input) {
  const {ids, captain, keeper, bowlingOrder} = data;
  check(!s.confirmed && Array.isArray(ids) && ids.length === 11 && ids.every(id => s.lineup.ids.includes(id))
    && typeof captain === "string" && typeof keeper === "string", "Confirm your own XI with a captain and keeper.");
  check(bowlingOrder === undefined || Array.isArray(bowlingOrder) && bowlingOrder.every(id => typeof id === "string"),
    "Check your bowling order.");
  const lineup = {...s.lineup, ids, keeper, captain, bowlingOrder:bowlingOrder ?? s.lineup.bowlingOrder};
  const issue = validateLineup(lineup, "practice", "");
  check(!issue, issue ?? "Invalid XI.");
  s.lineup = lineup;
  s.confirmed = true;
}

async function tournament(room: Room, duel: Duel) {
  let entries = shuffle(room.seats.map((_, i) => i), randomFor(room.seed + "/bracket"));
  while (entries.length > 1) {
    const round = roundName(entries.length);
    const next = [];
    for (let i = 0; i < entries.length; i += 2) {
      const home = entries[i], away = entries[i+1];
      const result = await duel(room.seats[home].lineup, room.seats[away].lineup, room.seed + "/" + room.fixtures.length);
      const match = result.matches[0];
      match.stage = round;
      const winner = match.result === "Lost" ? away : home;
      if (match.result === "Tied") {
        // The randomly drawn higher seed advances after three unresolved Super Overs.
        match.result = "Won";
        match.margin = "Higher bracket seed";
        result.wins = 1;
      }
      room.fixtures.push({home, away, winner, round, result});
      next.push(winner);
    }
    entries = next;
  }
  room.phase = "finished";
}

// The caller works on an isolated snapshot and commits only a successful transition.
export async function changeRoom(room: Room, me: number, data: Input, duel: Duel, browser?: string) {
  const action = data.action;
  if (action === "join") {
    check(me < 0 && browser && room.phase === "lobby" && room.seats.length < room.size, "This room is full or has started.", 409);
    const player = seat(data.name, room.revision + 1);
    check(!nameTaken(room, player.lineup.name), "Choose a different team name.");
    room.members.push(browser);
    room.seats.push(player);
  } else {
    const s = room.seats[me];
    check(s && me < room.members.length, "Join the room first.", 403);
    if (room.phase === "lobby") {
      if (action === "ready") {
        const {formation, plan} = data;
        check(isBowlingPlan(plan) && (formation === undefined || isFormation(formation)), "Choose a valid formation and bowling plan.");
        if (formation) check(roomCompletion(new Set(), formation)(players(s.lineup.ids)), "Try another formation to fill all eleven slots.");
        s.lineup.formation = formation;
        s.lineup.bowlingPlan = plan;
        s.ready = true;
        s.setupRevision = room.revision + 1;
      } else if (action === "unready") {
        s.ready = false;
        s.setupRevision = room.revision + 1;
      } else if (action === "leave") {
        room.seats.splice(me,1);
        room.members.splice(me,1);
      } else {
        check(action === "start" && me === 0, "Only the host can start the draft.", 403);
        start(room);
      }
    } else if (room.phase === "draft") {
      check(room.turn === me, "Wait for your turn.", 403);
      if (action === "pick") pick(room, me, data);
      else {
        const reroll = action === "reroll";
        check(reroll ? room.squad && s.rerolls > 0 : action === "roll" && !room.squad, "That roll is unavailable.");
        draw(room, me);
        if (reroll) s.rerolls--;
      }
    } else {
      check(room.phase === "confirm" && action === "confirm", "This action is no longer available.", 409);
      confirm(s, data);
      if (room.seats.every(player => player.confirmed)) await tournament(room, duel);
    }
  }
  room.revision++;
}
