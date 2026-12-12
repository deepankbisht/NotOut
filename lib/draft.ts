import historicalData from "../data/ipl.json";

export const budget = 100;
export const maxOverseas = 4;
export const roles = ["BAT", "WK", "AR", "BOWL"] as const;
export type Role = (typeof roles)[number];
export type Mode = "daily" | "practice";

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

export function draftSquads(mode: Mode, day: string) {
  if (mode === "practice") return squads;
  return [...squads].sort((a, b) => hash(day + a.id) - hash(day + b.id)).slice(0, 8);
}

export function canBowl(player: Player) {
  return (player.role === "BOWL" || player.role === "AR") && player.delivered >= 12;
}

export function validateLineup(lineup: Lineup, mode: Mode, day: string) {
  const pool = new Set(draftSquads(mode, day).map((squad) => squad.id));
  const players = lineup.ids.map((id) => playersById.get(id));
  if (players.length !== 11 || players.some((player) => !player || !pool.has(player.squad))) {
    return "Pick 11 eligible players from this draft pool.";
  }
  const xi = players as Player[];
  if (new Set(xi.map((player) => player.person)).size !== 11) return "Each cricketer can appear only once.";
  if (xi.filter((player) => player.overseas).length > maxOverseas) return "Pick up to four overseas players.";
  if (xi.reduce((sum, player) => sum + player.cost, 0) > budget) return "Your XI must fit within 100 credits.";
  if (xi.filter(canBowl).length < 5) return "Pick at least five players who can bowl.";
  if (!xi.some((player) => player.id === lineup.keeper && player.role === "WK")) {
    return "Designate a wicketkeeper from your XI.";
  }
  if (!lineup.ids.includes(lineup.captain)) return "Appoint a captain from your XI.";
  if (!lineup.name.trim() || lineup.name.trim().length > 32) return "Use a team name of 1–32 characters.";
  return null;
}

export function completeDraft(existing: Player[], pool: Squad[]) {
  const remaining = pool.flatMap((squad) => squad.players).sort((a, b) => a.cost - b.cost || b.matches - a.matches);
  const xi = [...existing];

  function add(criteria: (player: Player) => boolean) {
    const cap = budget - xi.reduce((sum, player) => sum + player.cost, 0);
    const overseasSpots = maxOverseas - xi.filter((player) => player.overseas).length;
    const player = remaining.find((candidate) => criteria(candidate) && candidate.cost <= cap
      && (!candidate.overseas || overseasSpots > 0) && !xi.some((picked) => picked.person === candidate.person));
    if (player) xi.push(player);
    return Boolean(player);
  }

  if (!xi.some((player) => player.role === "WK") && (xi.length >= 11 || !add((p) => p.role === "WK"))) {
    return null;
  }
  while (xi.filter(canBowl).length < 5) {
    if (xi.length >= 11 || !add(canBowl)) return null;
  }
  while (xi.length < 11) {
    if (!add(() => true)) return null;
  }
  return existing.length ? xi : xi.sort((a, b) => a.order - b.order);
}
