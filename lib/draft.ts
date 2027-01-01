import {ownSide, teamNameIssue} from "./team-name";
import {isBowlingPlan, type BowlingPlan} from "./bowling-plan";
import pool from "../data/draft-pool.json";
import type {Rating} from "./season-rating";
import {bowlingPreferenceMargin, minimumBowlingOptions} from "./rules";

export const maxOverseas = 4;
export const roles = ["BAT", "WK", "AR", "BOWL"] as const;
export type Role = (typeof roles)[number];
export type Formation = Record<Role, number>;

export function roleCounts(players: readonly Player[]): Formation {
  const counts = {BAT: 0, WK: 0, AR: 0, BOWL: 0};
  for (const player of players) counts[player.role]++;
  return counts;
}

export function isFormation(value: unknown): value is Formation {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== roles.length) return false;
  const counts = value as Formation;
  return roles.every(role => Number.isInteger(counts[role]) && counts[role] >= 0)
    && counts.WK >= 1 && counts.WK <= battingPositions.length - minimumBowlingOptions
    && counts.AR + counts.BOWL >= lowerOrderSize
    && roles.reduce((sum, role) => sum + counts[role], 0) === battingPositions.length;
}

export type Mode = "daily" | "solo" | "practice";
export const rerollLimit = 3;
export const battingPositions = Array.from({length: 11}, (_, index) => index + 1);
export const lowerOrderStart = 8;
export const lowerOrderSize = battingPositions.length - lowerOrderStart + 1;
export const battingBands = new Map([[1, "Top order · 1–3"], [4, "Middle order · 4–7"],
  [lowerOrderStart, "Lower order · 8–11 · Bowlers & all-rounders"]]);

export const roleNames: Record<Role, string> = {
  BAT: "Batter",
  WK: "Wicketkeeper",
  AR: "All-rounder",
  BOWL: "Bowler",
};

type Club = "CSK" | "DC" | "DD" | "DEC" | "GL" | "GT" | "KKR" | "KTK" | "KXIP" | "LSG"
  | "MI" | "PBKS" | "PWI" | "RCB" | "RPS" | "RR" | "SRH";
// The build packs each player once. The simulator keeps the full phase distributions on the server.
export type DraftRecord = [
  person: string, name: string, role: string, overseas: boolean | null, matches: number, runs: number,
  balls: number, wickets: number, conceded: number, delivered: number, catches: number, stumpings: number,
  positions: number[], powerplayBalls: number, performance: number, impact: number, overall: number,
];

export interface Player {
  id: string;
  person: string;
  name: string;
  overseas: boolean | null;
  matches: number;
  runs: number;
  balls: number;
  wickets: number;
  conceded: number;
  delivered: number;
  catches: number;
  stumpings: number;
  powerplayBalls: number;
  rating?: Rating;
  role: Role;
  battingPositions: number[];
  squad: string;
  club: Club;
  year: number;
}
export interface Squad {
  id: string;
  club: string;
  short: Club;
  year: number;
  players: Player[];
}
export interface Lineup {
  ids: string[];
  bowlingOrder?: string[];
  bowlingPlan?: BowlingPlan;
  formation?: Formation;
  captain: string;
  keeper: string;
  name: string;
  draft?: RollDraft;
}

export interface RollPick {
  draw: number;
  id: string;
}

export interface RollDraft {
  seed: string;
  picks: RollPick[];
}

export const clubColors: Record<Club, string> = {
  CSK: "#f8c84c", KKR: "#be9cf0", RR: "#f697b5", SRH: "#fa996b",
  KXIP: "#fa8796", MI: "#75b4ff", DC: "#91aaff", RCB: "#ff8c87",
  DD: "#a6a9fc", DEC: "#97a9d0", GL: "#ffad69", GT: "#87add4", KTK: "#e99872",
  LSG: "#80c5ef", PBKS: "#fa8796", PWI: "#79c8da", RPS: "#c4a1e9",
};

export const squads: Squad[] = pool.map(({players, ...squad}) => ({
  ...squad,
  short: squad.short as Club,
  players: (players as DraftRecord[]).map(([person, name, code, overseas, matches, runs, balls, wickets, conceded,
    delivered, catches, stumpings, battingPositions, powerplayBalls, performance, impact, overall]) => {
    const role = code as Role;
    return {
      id: squad.id + "-" + person, squad: squad.id, club: squad.short as Club, year: squad.year,
      person, name, role, overseas, matches, runs, balls, wickets, conceded, delivered, catches, stumpings,
      battingPositions, powerplayBalls, rating: matches ? {role, performance, impact, overall} : undefined,
    };
  }),
}));
export const playersById = new Map(squads.flatMap((squad) => squad.players.map((p) => [p.id, p])));
export const squadsById = new Map(squads.map((squad) => [squad.id, squad]));

export function hash(value: string) {
  let result = 2166136261;
  for (const character of value) {
    result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  }
  return result >>> 0;
}

export function randomFor(key: string) {
  let seed = hash(key) || 1;
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function dayInIndia(now = Date.now()) {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

export function getChallenge(now = Date.now()) {
  const day = dayInIndia(now);
  return {day, closesAt: Date.parse(day + "T00:00:00+05:30") + 86_400_000, serverTime: now};
}

export type Challenge = ReturnType<typeof getChallenge>;

export function shuffle<T>(items: readonly T[], random: () => number) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

export function rollDeck(mode: Mode, day: string, seed: string) {
  const random = randomFor(mode === "daily" ? `ipl-draft/${day}` : `ipl-${mode}/${seed}`);
  return shuffle(squads, random).slice(0, battingPositions.length + rerollLimit);
}

export function canBowl(player: Player) {
  return player.role !== "WK" && player.delivered >= 12;
}

export function defaultBowlingOrder<T extends Pick<Player, "wickets" | "conceded" | "delivered"> &
  ({powerplayBalls: number} | {bowling: number[][]})>(
  eligible: readonly T[],
) {
  const strength = (player: T) => (player.wickets * 25 - player.conceded + player.delivered * 1.25) / (player.delivered + 48);
  const powerplayBalls = (player: T) => "powerplayBalls" in player ? player.powerplayBalls : player.bowling[0].reduce((total, count) => total + count, 0);
  const ranked = [...eligible].sort((a, b) => strength(b) - strength(a));
  const opening = ranked.slice(0, minimumBowlingOptions).sort((a, b) => powerplayBalls(b) - powerplayBalls(a)).slice(0, 2);
  return [...opening, ...ranked.filter((player) => !opening.includes(player))];
}

export function playsAt(player: Player, position: number) {
  if (!(player.matches > 0) || !battingPositions.includes(position)) return false;
  // The opening pair can face the first ball in either order.
  if (position <= 2) return player.battingPositions.includes(1) || player.battingPositions.includes(2);
  // Batting eligibility and bowling workload are independent. A player can
  // appear in the lower order without qualifying for the five-man rotation.
  return position < lowerOrderStart ? player.battingPositions.includes(position)
    : player.role === "BOWL" || player.role === "AR";
}

export function battingSlotIssue(player: Player, position: number) {
  if (position === 1 || position === 2) return `${player.name} did not bat as an opener for ${player.club} in ${player.year}.`;
  return position >= lowerOrderStart ? `Pick a bowler or all-rounder at No. ${position}.`
    : `${player.name} did not bat at No. ${position} for ${player.club} in ${player.year}.`;
}

function pickIssue(picked: Player[], player: Player) {
  if (picked.some((choice) => choice.person === player.person)) return "Cricketer already drafted.";
  if (picked.length >= 11) return "Your XI is full.";
  const openSlots = 10 - picked.length;
  const xi = [...picked, player];
  if (xi.filter((choice) => choice.overseas).length > maxOverseas) return "Overseas limit reached.";
  const bowlingNeeded = Math.max(0, minimumBowlingOptions - xi.filter(canBowl).length);
  const keeperNeeded = Number(!xi.some((choice) => choice.role === "WK"));
  if (bowlingNeeded + keeperNeeded > openSlots) {
    if (!openSlots) return keeperNeeded ? "Your last pick must be a wicketkeeper." : "Your last pick must be a bowling option.";
    return "Leave enough places for a keeper and five bowling options.";
  }
  return null;
}

type BattingXI = readonly (Player | undefined)[];

function validPositions(slots: BattingXI) {
  return slots.length === battingPositions.length && slots.every((player, i) => !player || playsAt(player, i + 1));
}

// Free Draft has enough different domestic bowlers at every position that
// even ten existing selections cannot exhaust a slot. Check the actual pool
// so a future, smaller archive falls back to the general search.
const freePool = [...playersById.values()];
const deepBowlingPool = battingPositions.every((position) =>
  new Set(freePool.filter((p) => !p.overseas && canBowl(p) && playsAt(p, position))
    .map((p) => p.person)).size >= battingPositions.length);
const keepers = freePool.filter((p) => p.role === "WK" && p.matches);

function canFinishFree(slots: BattingXI) {
  if (!deepBowlingPool) return Boolean(finishFreeDraft(slots));
  if (!validPositions(slots)) return false;
  const picked = slots.filter((p) => p !== undefined);
  const open = slots.length - picked.length;
  const overseas = picked.filter((p) => p.overseas).length;
  const keeperNeeded = !picked.some((p) => p.role === "WK");
  const bowlingNeeded = Math.max(0, minimumBowlingOptions - picked.filter(canBowl).length);
  if (overseas > maxOverseas || open < bowlingNeeded + Number(keeperNeeded)) return false;
  // Reserve the keeper first. Any remaining slot can then be filled independently.
  return !keeperNeeded || keepers.some((p) => (!p.overseas || overseas < maxOverseas)
    && battingPositions.some((position) => !slots[position - 1] && playsAt(p, position))
    && !picked.some((choice) => choice.person === p.person));
}

export function draftAvailability(slots: BattingXI, roster: Player[], futureSquads?: readonly Squad[], formation?: Formation) {
  const finish = futureSquads || formation ? draftCompletion(futureSquads, undefined, formation) : canFinishFree;
  const picked = slots.filter((player) => player !== undefined);
  const filled = roleCounts(picked);
  const placements = new Map<string, number[]>();
  const issues = new Map<string, string | null>(roster.map((player) => {
    if (!player.matches) return [player.id, "No match appearance was recorded for this season."];
    if (formation && filled[player.role] >= formation[player.role]) {
      return [player.id, `Your formation has no open ${roleNames[player.role].toLowerCase()} slots.`];
    }
    const issue = pickIssue(picked, player);
    if (issue) return [player.id, issue];
    const positions = battingPositions.filter(position => playsAt(player, position));
    if (!positions.length) return [player.id, "No eligible batting position this season."];
    const open = positions.filter(position => !slots[position - 1]);
    if (!open.length) return [player.id, "All eligible batting positions are filled."];
    // The remaining slot constraints are identical for every open lower-order place.
    let fitsLowerOrder: boolean | undefined;
    const allowed = open.filter((position) => {
      if (position >= lowerOrderStart && fitsLowerOrder !== undefined) return fitsLowerOrder;
      const next = [...slots];
      next[position - 1] = player;
      const fits = Boolean(finish(next));
      if (position >= lowerOrderStart) fitsLowerOrder = fits;
      return fits;
    });
    placements.set(player.id, allowed);
    return [player.id, allowed.length ? null : formation ? "This pick leaves no way to finish your formation." : futureSquads
      ? "This pick leaves no valid XI in the remaining rolls."
      : "This pick leaves no valid XI in the draft pool."];
  }));
  return {issues, placements, canReroll: Boolean(futureSquads && finish(slots))};
}

// Keep the seeded order and original indices for submission. A squad is usable
// only if at least one placement leaves a way to finish the entire XI.
export function nextPlayableRoll(slots: BattingXI, deck: readonly Squad[], start: number, formation?: Formation) {
  for (let draw = start; draw < deck.length; draw++) {
    const squad = deck[draw];
    const available = draftAvailability(slots, squad.players, deck.slice(draw + 1), formation);
    if (squad.players.some(player => available.issues.get(player.id) === null)) return {draw, squad, available};
    if (!available.canReroll) break;
  }
}

// Quick fill takes the same next playable squad as a manual roll, including
// an already revealed squad. It cannot shop ahead for a higher-rated season.
export function fillRolledDraft(existing: BattingXI, deck: readonly Squad[], start: number, formation?: Formation) {
  const slots = [...existing];
  const picks: RollPick[] = [];
  let next = start;
  while (slots.includes(undefined)) {
    const roll = nextPlayableRoll(slots, deck, next, formation);
    if (!roll) return null;
    const {draw, squad, available: {placements}} = roll;
    const player = preferredRatedPlayer(squad.players.filter(p => placements.get(p.id)?.length), p => p.rating?.overall);
    if (!player) return null;
    slots[placements.get(player.id)![0] - 1] = player;
    picks.push({draw, id: player.id});
    next = draw + 1;
  }
  return {players: slots as Player[], picks, next};
}

// A slot search needs one placement per player. Stop after the visible results
// plus one more to tell the UI whether the search can be narrowed.
export function freeSlotMatches(slots: BattingXI, candidates: Player[], position: number, formation?: Formation, suggest = false) {
  if (!battingPositions.includes(position) || slots[position - 1]) return [];
  const finish = formation ? draftCompletion(undefined, undefined, formation) : canFinishFree;
  const picked = slots.filter(p => p !== undefined);
  const counts = roleCounts(picked);
  const seen = new Set<string>();
  const matches: Player[] = [];
  const next = [...slots];
  for (const player of candidates) {
    if (!playsAt(player, position) || (suggest && seen.has(player.person)) ||
        (formation && counts[player.role] >= formation[player.role]) || pickIssue(picked, player)) continue;
    next[position - 1] = player;
    if (!finish(next)) continue;
    seen.add(player.person);
    matches.push(player);
    if (matches.length === (suggest ? 6 : 31)) break;
  }
  return matches;
}

export function completeDraft(slots: BattingXI, getRating?: (player: Player) => number | undefined, formation?: Formation) {
  return getRating || formation ? draftCompletion(undefined, getRating, formation)(slots) : finishFreeDraft(slots);
}

export function canCompleteDraft(slots: BattingXI, futureSquads?: readonly Squad[], formation?: Formation) {
  return futureSquads || formation ? Boolean(draftCompletion(futureSquads, undefined, formation)(slots)) : canFinishFree(slots);
}

// A free pick only competes for a batting slot and a unique cricketer. Eleven
// distinct people per interchangeable group suffice even with ten picks locked.
function limitEquivalent<T extends {player: Player; bowl: number; overseas: number}>(options: T[]) {
  const seen = new Map<string, Set<string>>();
  return options.filter(({player, bowl, overseas}) => {
    const key = player.role + bowl + overseas;
    const people = seen.get(key) ?? new Set<string>();
    if (people.size >= battingPositions.length || people.has(player.person)) return false;
    people.add(player.person);
    seen.set(key, people);
    return true;
  });
}

// A group of roles may need every position it can still occupy. Reserve those
// positions together, e.g. when only three slots can take two BAT and a WK.
function reservePositions<T extends {player: Player; bowl: number; overseas: number; roll: number}>(
  choices: T[][], needed: Formation, bowlers: number, overseas: number,
) {
  const masks = choices.map(row => roles.reduce((mask, role, i) =>
    row.some(option => option.player.role === role) ? mask | (1 << i) : mask, 0));
  for (let group = 1; group < (1 << roles.length) - 1; group++) {
    let demand = 0;
    for (let i = 0; i < roles.length; i++) if (group & (1 << i)) demand += needed[roles[i]];
    if (!demand) continue;
    const capacity = masks.filter(mask => mask & group).length;
    if (capacity < demand) return false;
    if (capacity === demand) {
      for (let i = 0; i < masks.length; i++) if (masks[i] & group) masks[i] &= group;
    }
  }
  const allowed = masks.map(mask => roles.filter((_, i) => mask & (1 << i)));
  for (let i = 0; i < choices.length; i++) {
    choices[i] = choices[i].filter(option => allowed[i].includes(option.player.role));
  }
  // Count distinct people and draws, not just the number of player-season cards.
  let possibleBowlers = 0;
  let minimumOverseas = 0;
  for (const role of roles) {
    if (!needed[role]) continue;
    const people = new Set<string>(), domestic = new Set<string>(), bowling = new Set<string>();
    const draws = new Set<number>();
    let bowlingSlots = 0;
    for (const row of choices) {
      let canBowlHere = false;
      for (const option of row) {
        if (option.player.role !== role) continue;
        const person = option.player.person;
        people.add(person);
        if (option.roll) draws.add(option.roll);
        if (!option.overseas) domestic.add(person);
        if (option.bowl) {
          bowling.add(person);
          canBowlHere = true;
        }
      }
      if (canBowlHere) bowlingSlots++;
    }
    if (people.size < needed[role] || (draws.size && draws.size < needed[role])) return false;
    possibleBowlers += Math.min(needed[role], bowling.size, bowlingSlots);
    minimumOverseas += Math.max(0, needed[role] - domestic.size);
  }
  return possibleBowlers >= bowlers && minimumOverseas <= overseas;
}

function draftCompletion(futureSquads?: readonly Squad[], getRating?: (player: Player) => number | undefined,
  formation?: Formation, poolSquads = squads, reduceChoices = Boolean(formation && !futureSquads)) {
  const pool = (futureSquads ?? poolSquads).flatMap((squad, index) => squad.players.map((player) => ({
    player, id: player.id, roll: futureSquads ? 1 << index : 0,
    bowl: Number(canBowl(player)), keep: Number(player.role === "WK"), overseas: Number(player.overseas),
    rating: getRating?.(player) ?? 0,
  }))).sort((a, b) => b.rating - a.rating || b.player.matches - a.player.matches);
  const byPosition = battingPositions.map((position) => {
    const choices = pool.filter(({player}) => playsAt(player, position) && (!formation || formation[player.role]));
    return reduceChoices ? limitEquivalent(choices) : choices;
  });

  return (existing: BattingXI): Player[] | null => {
    if (!validPositions(existing)) return null;
    const slots = [...existing];
    const picked = slots.filter((player) => player !== undefined);
    const taken = new Set(picked.map((player) => player.person));
    const open = battingPositions.map((_, index) => index).filter((index) => !slots[index]);
    if (futureSquads && open.length > futureSquads.length) return null;
    const overseasSpots = maxOverseas - picked.filter((player) => player.overseas).length;
    const bowlingPlaces = Math.max(0, minimumBowlingOptions - picked.filter(canBowl).length);
    const needed = formation && {...formation};
    if (needed) {
      if (!isFormation(needed)) return null;
      for (const player of picked) if (--needed[player.role] < 0) return null;
    }
    const keeperPlace = needed?.WK ?? Number(!picked.some((player) => player.role === "WK"));

    function search(open: number[], usedRolls: number, bowlers: number, keeper: number, overseas: number): boolean {
      if (overseas < 0 || open.length < bowlers + keeper) return false;
      if (!open.length) return true;

      // Fill the most constrained remaining position first to avoid stranding rare slots.
      let next = -1;
      let options: typeof pool = [];
      let bowlingSlots = 0;
      let keeperSlots = 0;
      let domesticSlots = 0;
      let usableRolls = 0;
      const rows = open.map(index => byPosition[index].filter(({player, roll, overseas: foreign, bowl, keep}) =>
        !(roll & usedRolls) && foreign <= overseas && !taken.has(player.person)
        && (!needed || needed[player.role] > 0 && (open.length > bowlers + keeper || bowl || keep))));
      if (needed && !reservePositions(rows, needed, bowlers, overseas)) return false;
      for (let i = 0; i < open.length; i++) {
        const index = open[i];
        const choices = rows[i];
        if (!choices.length) return false;
        if (next < 0 || choices.length < options.length) {
          next = index;
          options = choices;
        }
        bowlingSlots += Number(choices.some(({bowl}) => bowl));
        keeperSlots += Number(choices.some(({keep}) => keep));
        domesticSlots += Number(choices.some(({overseas: foreign}) => !foreign));
        for (const {roll} of choices) usableRolls |= roll;
      }
      if (bowlingSlots < bowlers || keeperSlots < keeper || domesticSlots + overseas < open.length) return false;
      if (futureSquads) {
        let rollCount = 0;
        for (let rolls = usableRolls; rolls; rolls &= rolls - 1) rollCount++;
        if (rollCount < open.length) return false;
      }
      if (getRating) {
        const preferred = preferredRatedPlayer(options, (option) => option.rating);
        if (preferred && preferred !== options[0]) options = [preferred, ...options.filter((option) => option !== preferred)];
      }
      const remaining = open.filter((index) => index !== next);
      for (const option of options) {
        const {player} = option;
        taken.add(player.person);
        if (needed) needed[player.role]--;
        slots[next] = player;
        if (search(remaining, usedRolls | option.roll, Math.max(0, bowlers - option.bowl), Math.max(0, keeper - option.keep),
          overseas - option.overseas)) return true;
        if (needed) needed[player.role]++;
        taken.delete(player.person);
      }
      slots[next] = undefined;
      return false;
    }

    return search(open, 0, bowlingPlaces, keeperPlace, overseasSpots) ? slots as Player[] : null;
  };
}

const finishFreeDraft = draftCompletion();

// Room picks lock a cricketer across every season. Remove locked people
// before reducing equivalent options, including when the last slot is rare.
export function roomCompletion(blocked: ReadonlySet<string>, formation?: Formation, rating?: (player: Player) => number) {
  const pool = squads.map(squad => ({...squad, players: squad.players.filter(p => !blocked.has(p.person))}));
  return draftCompletion(undefined, rating, formation, pool, true);
}

// One season, no one-pick-per-roll restriction. Use the same slot and near-tie
// rules as Quick fill. This is a suggested XI, not an official IPL selection.
export function seasonXI(year: number, formation?: Formation): Lineup | null {
  const pool = squads.filter((squad) => squad.year === year);
  if (!pool.length) return null;
  const rating = (player: Player) => player.rating?.overall;
  const players = draftCompletion(undefined, rating, formation, pool)(battingPositions.map(() => undefined));
  if (!players) return null;
  return {
    ...(formation && {formation}), name: `IPL ${year} XI`, ids: players.map((player) => player.id),
    captain: preferredRatedPlayer(players, rating)!.id,
    keeper: players.find((player) => player.role === "WK")!.id,
    bowlingOrder: defaultBowlingOrder(players.filter(canBowl)).map((player) => player.id),
  };
}

export function readChallengeXI(value: unknown): Lineup | null {
  const lineup = readSharedXI(value);
  if (!lineup) return null;
  const players = lineup.ids.map(id => playersById.get(id)!);
  const years = new Set(players.map(player => player.year));
  // Links made before a manual swap can omit the rotation. Scout the same five who will bowl.
  const bowlingOrder = lineup.bowlingOrder ?? defaultBowlingOrder(players.filter(canBowl)).map(player => player.id);
  return {...lineup, bowlingOrder, name: years.size === 1 ? `IPL ${[...years][0]} XI` : "Challenger XI"};
}

export function validateLineup(lineup: Lineup, mode: Mode, day: string) {
  const players = lineup.ids.map((id) => playersById.get(id));
  if (players.length !== 11 || players.some((player) => !player?.matches)) {
    return "Pick 11 eligible players from this draft pool.";
  }
  const xi = players as Player[];
  const {formation} = lineup;
  if (formation !== undefined) {
    const counts = roleCounts(xi);
    if (!isFormation(formation) || roles.some(role => counts[role] !== formation[role])) {
      return "The playing XI must match the selected formation.";
    }
  }
  if (new Set(xi.map((player) => player.person)).size !== 11) return "Each cricketer can appear only once.";
  const incorrect = xi.findIndex((player, index) => !playsAt(player, index + 1));
  if (incorrect >= 0) {
    const player = xi[incorrect];
    return battingSlotIssue(player, incorrect + 1);
  }
  if (xi.filter((player) => player.overseas).length > maxOverseas) return "Pick up to four overseas players.";
  const bowlingIds = new Set(xi.filter(canBowl).map((player) => player.id));
  if (bowlingIds.size < minimumBowlingOptions) return "Pick at least five bowling options. Eligible all-rounders and part-time bowlers count.";
  if (lineup.bowlingPlan !== undefined && !isBowlingPlan(lineup.bowlingPlan)) return "Choose a valid bowling plan.";
  const order = lineup.bowlingOrder;
  if (order && (order.length !== bowlingIds.size || new Set(order).size !== bowlingIds.size || order.some((id) => !bowlingIds.has(id)))) {
    return "Include each eligible bowler once in the bowling order.";
  }
  if (!xi.some((player) => player.id === lineup.keeper && player.role === "WK")) {
    return "Designate a wicketkeeper from your XI.";
  }
  if (!lineup.ids.includes(lineup.captain)) return "Appoint a captain from your XI.";
  const nameIssue = teamNameIssue(lineup.name);
  if (nameIssue) return nameIssue;
  if ((mode !== "practice" || lineup.draft) && !validRolls(lineup, mode, day)) {
    return "Draft one player from each rolled squad before submitting.";
  }
  return null;
}

export function readSharedXI(value: unknown): Lineup | null {
  if (typeof value !== "string" || value.length > 512) return null;
  const parts = value.split("~");
  if (parts.length !== 4 && parts.length !== 5) return null;
  const [batting, captain, keeper, rotation, plan] = parts;
  if (plan !== undefined && !isBowlingPlan(plan)) return null;
  const ids = batting.split(",");
  const at = (position: string) => /^(?:[1-9]|1[01])$/.test(position) ? ids[Number(position) - 1] : "";
  const lineup = {ids, ...(plan && {bowlingPlan: plan}), name: ownSide, captain: at(captain), keeper: at(keeper),
    bowlingOrder: rotation ? rotation.split(",").map(at) : undefined};
  return validateLineup(lineup, "practice", "") ? null : lineup;
}

function validRolls(lineup: Lineup, mode: Mode, day: string) {
  const draft = lineup.draft;
  if (!draft || draft.picks.length !== 11 || (mode === "daily" && draft.seed !== day)) return false;
  const deck = rollDeck(mode, day, draft.seed);
  const ids = new Set(draft.picks.map((pick) => pick.id));
  return ids.size === 11 && draft.picks.every(({draw, id}, index) => Number.isInteger(draw)
    && draw > (draft.picks[index - 1]?.draw ?? -1)
    && lineup.ids.includes(id)
    && deck[draw]?.id === playersById.get(id)?.squad);
}

export function preferredRatedPlayer<T extends {id: string}>(
  candidates: readonly T[], getRating: (candidate: T) => number | undefined,
) {
  const ranked = candidates.flatMap((candidate) => {
    const score = getRating(candidate);
    return score === undefined ? [] : [{candidate, score, role: playersById.get(candidate.id)?.role}];
  }).sort((a, b) => b.score - a.score);

  const leader = ranked[0];
  if (leader?.role !== "BAT") return leader?.candidate;
  // Measure the gap from the highest rating so near ties cannot chain across several players.
  const bowler = ranked.find((entry) => entry.role === "BOWL" && leader.score - entry.score < bowlingPreferenceMargin);
  if (!bowler) return leader.candidate;
  const other = ranked.find((entry) => entry.role !== "BAT" && entry.role !== "BOWL" && entry.score > bowler.score);
  return (other ?? bowler).candidate;
}
