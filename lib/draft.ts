import pool from "../data/draft-pool.json";
import type {Rating} from "./season-rating";
import {minimumBowlingOptions} from "./rules";

export const maxOverseas = 4;
export const roles = ["BAT", "WK", "AR", "BOWL"] as const;
export type Role = (typeof roles)[number];
export type Mode = "daily" | "solo" | "practice";
export type RollMode = Exclude<Mode, "practice">;
export const rerollLimit = 3;
export const battingPositions = Array.from({length: 11}, (_, index) => index + 1);
export const battingBands = new Map([[1, "Top order · 1–3"], [4, "Middle order · 4–7"], [8, "Lower order · 8–11"]]);
const bowlingPreferenceMargin = 5;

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

export function rollDeck(mode: RollMode, day: string, seed: string) {
  const random = randomFor(mode === "daily" ? `ipl-draft/${day}` : `ipl-solo/${seed}`);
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
  return player.matches > 0 && player.battingPositions.includes(position);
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

export function draftAvailability(slots: BattingXI, roster: Player[], futureSquads?: readonly Squad[]) {
  const finish = futureSquads ? draftCompletion(futureSquads) : finishFreeDraft;
  const picked = slots.filter((player) => player !== undefined);
  const placements = new Map<string, number[]>();
  const issues = new Map<string, string | null>(roster.map((player) => {
    if (!player.matches) return [player.id, "No match appearance was recorded for this season."];
    const issue = pickIssue(picked, player);
    if (issue) return [player.id, issue];
    if (!player.battingPositions.length) return [player.id, "No batting position was recorded for this season."];
    const open = player.battingPositions.filter((position) => !slots[position - 1]);
    if (!open.length) return [player.id, "This player's season batting positions are filled."];
    const allowed = open.filter((position) => {
      const next = [...slots];
      next[position - 1] = player;
      return Boolean(finish(next));
    });
    placements.set(player.id, allowed);
    return [player.id, allowed.length ? null : futureSquads
      ? "This pick leaves no valid XI in the remaining rolls."
      : "This pick leaves no valid XI in the draft pool."];
  }));
  return {issues, placements, canReroll: Boolean(futureSquads && finish(slots))};
}

export function completeDraft(slots: BattingXI, getRating?: (player: Player) => number | undefined) {
  return getRating ? draftCompletion(undefined, getRating)(slots) : finishFreeDraft(slots);
}

export function canCompleteDraft(slots: BattingXI, futureSquads?: readonly Squad[]) {
  return Boolean(futureSquads ? draftCompletion(futureSquads)(slots) : finishFreeDraft(slots));
}

function draftCompletion(futureSquads?: readonly Squad[], getRating?: (player: Player) => number | undefined) {
  const pool = (futureSquads ?? squads).flatMap((squad, index) => squad.players.map((player) => ({
    player, id: player.id, roll: futureSquads ? 1 << index : 0,
    bowl: Number(canBowl(player)), keep: Number(player.role === "WK"), overseas: Number(player.overseas),
    rating: getRating?.(player) ?? 0,
  }))).sort((a, b) => b.rating - a.rating || b.player.matches - a.player.matches);
  const byPosition = battingPositions.map((position) => pool.filter(({player}) => playsAt(player, position)));

  return (existing: BattingXI): Player[] | null => {
    const slots = [...existing];
    const picked = slots.filter((player) => player !== undefined);
    const taken = new Set(picked.map((player) => player.person));
    const open = battingPositions.map((_, index) => index).filter((index) => !slots[index]);
    if (futureSquads && open.length > futureSquads.length) return null;
    const overseasSpots = maxOverseas - picked.filter((player) => player.overseas).length;
    const bowlingPlaces = Math.max(0, minimumBowlingOptions - picked.filter(canBowl).length);
    const keeperPlace = Number(!picked.some((player) => player.role === "WK"));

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
      for (const index of open) {
        const choices = byPosition[index].filter(({player, roll, overseas: foreign}) => !(roll & usedRolls)
          && foreign <= overseas && !taken.has(player.person));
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
        slots[next] = player;
        if (search(remaining, usedRolls | option.roll, Math.max(0, bowlers - option.bowl), Math.max(0, keeper - option.keep),
          overseas - option.overseas)) return true;
        taken.delete(player.person);
      }
      slots[next] = undefined;
      return false;
    }

    return search(open, 0, bowlingPlaces, keeperPlace, overseasSpots) ? slots as Player[] : null;
  };
}

const finishFreeDraft = draftCompletion();

export function validateLineup(lineup: Lineup, mode: Mode, day: string) {
  const players = lineup.ids.map((id) => playersById.get(id));
  if (players.length !== 11 || players.some((player) => !player?.matches)) {
    return "Pick 11 eligible players from this draft pool.";
  }
  const xi = players as Player[];
  if (new Set(xi.map((player) => player.person)).size !== 11) return "Each cricketer can appear only once.";
  const incorrect = xi.findIndex((player, index) => !playsAt(player, index + 1));
  if (incorrect >= 0) {
    const player = xi[incorrect];
    return `${player.name} did not bat at No. ${incorrect + 1} for ${player.club} in ${player.year}.`;
  }
  if (xi.filter((player) => player.overseas).length > maxOverseas) return "Pick up to four overseas players.";
  const bowlingIds = new Set(xi.filter(canBowl).map((player) => player.id));
  if (bowlingIds.size < minimumBowlingOptions) return "Pick at least five bowling options. Eligible all-rounders and part-time bowlers count.";
  const order = lineup.bowlingOrder;
  if (order && (order.length !== bowlingIds.size || new Set(order).size !== bowlingIds.size || order.some((id) => !bowlingIds.has(id)))) {
    return "Include each eligible bowler once in the bowling order.";
  }
  if (!xi.some((player) => player.id === lineup.keeper && player.role === "WK")) {
    return "Designate a wicketkeeper from your XI.";
  }
  if (!lineup.ids.includes(lineup.captain)) return "Appoint a captain from your XI.";
  if (!lineup.name.trim() || lineup.name.trim().length > 32) return "Use a team name of 1–32 characters.";
  if (/[\p{Bidi_Control}\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(lineup.name) || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(lineup.name)) {
    return "Choose a visible team name without control characters.";
  }
  if (mode !== "practice" && !validRolls(lineup, mode, day)) {
    return "Draft one player from each rolled squad before submitting.";
  }
  return null;
}

export function readSharedXI(value: unknown): Lineup | null {
  if (typeof value !== "string" || value.length > 512) return null;
  const parts = value.split("~");
  if (parts.length !== 4) return null;
  const [batting, captain, keeper, rotation] = parts;
  const ids = batting.split(",");
  const at = (position: string) => /^(?:[1-9]|1[01])$/.test(position) ? ids[Number(position) - 1] : "";
  const lineup = {ids, name: "My IPL XI", captain: at(captain), keeper: at(keeper),
    bowlingOrder: rotation ? rotation.split(",").map(at) : undefined};
  return validateLineup(lineup, "practice", "") ? null : lineup;
}

function validRolls(lineup: Lineup, mode: RollMode, day: string) {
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
