import historicalData from "../data/ipl.json";
import {minimumBowlingOptions} from "./rules";

export const budget = 100;
export const maxOverseas = 4;
export const roles = ["BAT", "WK", "AR", "BOWL"] as const;
export type Role = (typeof roles)[number];
export type Mode = "daily" | "solo" | "practice";
export type RollMode = Exclude<Mode, "practice">;
export const rerollLimit = 3;
const bowlingPreferenceMargin = 5;

export const roleNames: Record<Role, string> = {
  BAT: "Batter",
  WK: "Wicketkeeper",
  AR: "All-rounder",
  BOWL: "Bowler",
};

type Club = "CSK" | "KKR" | "RR" | "SRH" | "KXIP" | "MI" | "DC" | "RCB";
type Profile = (typeof historicalData.squads)[number]["players"][number];

export interface Player extends Omit<Profile, "role"> {
  role: Role;
  squad: string;
  club: Club;
  year: number;
  cost: number;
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
};

export const squads: Squad[] = historicalData.squads.map(({players, ...squad}) => ({
  ...squad,
  short: squad.short as Club,
  players: players.map((player) => ({
    ...player,
    role: player.role as Role,
    squad: squad.id,
    club: squad.short as Club,
    year: squad.year,
    cost: Math.min(12, Math.round(6 + player.runs / player.matches / 9 + player.wickets / player.matches * 2.4)),
  })),
}));
export const baselines: Record<string, number[][]> = historicalData.baselines;
export const playersById = new Map(squads.flatMap((squad) => squad.players.map((p) => [p.id, p])));
export const squadsById = new Map(squads.map((squad) => [squad.id, squad]));
const minimumDraftCost = Math.min(...Array.from(playersById.values(), (player) => player.cost));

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
  return {day, closesAt: Date.parse(day + "T00:00:00+05:30") + 86_400_000};
}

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
  const deck = shuffle(squads, random);
  return [...deck, ...deck.slice(0, 11 + rerollLimit - deck.length)];
}

export function canBowl(player: Player) {
  return player.role !== "WK" && player.delivered >= 12;
}

export function pickIssue(picked: Player[], player: Player) {
  if (picked.some((choice) => choice.person === player.person)) return "Cricketer already drafted.";
  if (picked.length >= 11) return "Your XI is full.";
  const openSlots = 10 - picked.length;
  const xi = [...picked, player];
  const credits = budget - xi.reduce((sum, choice) => sum + choice.cost, 0);
  if (credits < 0) return "This player costs more than your remaining credits.";
  if (credits < openSlots * minimumDraftCost) return "This pick leaves too few credits to complete the XI.";
  if (xi.filter((choice) => choice.overseas).length > maxOverseas) return "Overseas limit reached.";
  const bowlingNeeded = Math.max(0, minimumBowlingOptions - xi.filter(canBowl).length);
  const keeperNeeded = Number(!xi.some((choice) => choice.role === "WK"));
  if (bowlingNeeded + keeperNeeded > openSlots) {
    if (!openSlots) return keeperNeeded ? "Your last pick must be a wicketkeeper." : "Your last pick must be a bowling option.";
    return "Leave enough places for a keeper and five bowling options.";
  }
  return null;
}

export function draftAvailability(picked: Player[], roster: Player[], futureSquads?: readonly Squad[]) {
  const finishRolls = futureSquads && draftCompletion(futureSquads.map((squad) => squad.players));
  const issues = new Map(roster.map((player) => {
    const issue = pickIssue(picked, player);
    if (issue) return [player.id, issue];
    const next = [...picked, player];
    const completion = finishRolls ? finishRolls(next) : completeDraft(next, squads);
    return [player.id, completion ? null : finishRolls
      ? "This pick leaves no valid XI in the remaining rolls."
      : "This pick leaves no valid XI in the draft pool."];
  }));
  return {issues, canReroll: Boolean(finishRolls?.(picked))};
}

function draftCompletion(slots: Player[][]) {
  const options = slots.map((players) => [...players].sort((a, b) => a.cost - b.cost).map((player) => ({
    player, bowl: Number(canBowl(player)), keep: Number(player.role === "WK"), overseas: Number(player.overseas),
  })));
  // This cheaper search ignores duplicates between slots to get a minimum credit cost.
  const cheapestByRole = options.map((group) => group.filter((option, index) => group.findIndex((other) =>
    other.bowl === option.bowl && other.keep === option.keep && other.overseas === option.overseas) === index));
  const minimums = new Map<string, number>();

  function minimumCost(index: number, places: number, bowlers: number, keeper: number, overseas: number): number {
    if (overseas < 0 || places < bowlers + keeper || places > options.length - index) return Infinity;
    if (!places) return 0;
    const key = [index, places, bowlers, keeper, overseas].join("/");
    const known = minimums.get(key);
    if (known !== undefined) return known;
    let cost = minimumCost(index + 1, places, bowlers, keeper, overseas);
    for (const option of cheapestByRole[index]) {
      cost = Math.min(cost, option.player.cost + minimumCost(index + 1, places - 1,
        Math.max(0, bowlers - option.bowl), Math.max(0, keeper - option.keep), overseas - option.overseas));
    }
    minimums.set(key, cost);
    return cost;
  }

  return (picked: Player[]): Player[] | null => {
    const taken = new Set(picked.map((player) => player.person));
    const added: Player[] = [];
    const remainingCredits = budget - picked.reduce((sum, player) => sum + player.cost, 0);
    const overseasSpots = maxOverseas - picked.filter((player) => player.overseas).length;
    const bowlingPlaces = Math.max(0, minimumBowlingOptions - picked.filter(canBowl).length);
    const keeperPlace = Number(!picked.some((player) => player.role === "WK"));

    function search(index: number, places: number, bowlers: number, keeper: number, overseas: number, credits: number): boolean {
      if (credits < minimumCost(index, places, bowlers, keeper, overseas)) return false;
      if (!places) return true;
      for (const option of options[index]) {
        const {player} = option;
        if (taken.has(player.person) || option.overseas > overseas || player.cost > credits) continue;
        taken.add(player.person);
        added.push(player);
        if (search(index + 1, places - 1, Math.max(0, bowlers - option.bowl), Math.max(0, keeper - option.keep),
          overseas - option.overseas, credits - player.cost)) return true;
        added.pop();
        taken.delete(player.person);
      }
      return search(index + 1, places, bowlers, keeper, overseas, credits);
    }

    return search(0, 11 - picked.length, bowlingPlaces, keeperPlace, overseasSpots, remainingCredits)
      ? [...picked, ...added] : null;
  };
}

export function validateLineup(lineup: Lineup, mode: Mode, day: string) {
  const players = lineup.ids.map((id) => playersById.get(id));
  if (players.length !== 11 || players.some((player) => !player)) {
    return "Pick 11 eligible players from this draft pool.";
  }
  const xi = players as Player[];
  if (new Set(xi.map((player) => player.person)).size !== 11) return "Each cricketer can appear only once.";
  if (xi.filter((player) => player.overseas).length > maxOverseas) return "Pick up to four overseas players.";
  if (xi.reduce((sum, player) => sum + player.cost, 0) > budget) return "Your XI must fit within 100 credits.";
  if (xi.filter(canBowl).length < minimumBowlingOptions) return "Pick at least five bowling options. Eligible all-rounders and part-time bowlers count.";
  if (!xi.some((player) => player.id === lineup.keeper && player.role === "WK")) {
    return "Designate a wicketkeeper from your XI.";
  }
  if (!lineup.ids.includes(lineup.captain)) return "Appoint a captain from your XI.";
  if (!lineup.name.trim() || lineup.name.trim().length > 32) return "Use a team name of 1–32 characters.";
  if (mode !== "practice" && !validRolls(lineup, mode, day)) {
    return "Draft one player from each rolled squad before submitting.";
  }
  return null;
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

export function completeDraft(existing: Player[], pool: Squad[], getRating?: (player: Player) => number | undefined) {
  const remaining = pool.flatMap((squad) => squad.players).sort((a, b) => a.cost - b.cost || b.matches - a.matches);
  const xi = [...existing];
  function finishWithSearch() {
    const byPerson = new Map<string, Player[]>();
    const drafted = new Set(existing.map((player) => player.person));
    for (const player of remaining) {
      if (drafted.has(player.person)) continue;
      const group = byPerson.get(player.person);
      if (group) group.push(player);
      else byPerson.set(player.person, [player]);
    }
    const completed = draftCompletion([...byPerson.values()])(existing);
    return completed && (existing.length ? completed : completed.sort((a, b) => a.order - b.order));
  }

  function add(criteria: (player: Player) => boolean) {
    const cap = budget - xi.reduce((sum, player) => sum + player.cost, 0);
    const overseasSpots = maxOverseas - xi.filter((player) => player.overseas).length;
    const eligible = remaining.filter((candidate) => criteria(candidate) && candidate.cost <= cap
      && (!candidate.overseas || overseasSpots > 0) && !xi.some((picked) => picked.person === candidate.person));
    const cheapest = eligible[0];
    const player = cheapest && getRating
      ? preferredRatedPlayer(eligible.filter((candidate) => candidate.cost === cheapest.cost), getRating) ?? cheapest
      : cheapest;
    if (player) xi.push(player);
    return Boolean(player);
  }

  if (!xi.some((player) => player.role === "WK") && (xi.length >= 11 || !add((p) => p.role === "WK"))) {
    return finishWithSearch();
  }
  while (xi.filter(canBowl).length < minimumBowlingOptions) {
    if (xi.length >= 11 || !add(canBowl)) return finishWithSearch();
  }
  while (xi.length < 11) {
    if (!add(() => true)) return finishWithSearch();
  }
  return existing.length ? xi : xi.sort((a, b) => a.order - b.order);
}
