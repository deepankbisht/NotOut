import {readFileSync} from "node:fs";
import {join} from "node:path";
import history from "../data/ipl-history.json";

export interface ArchiveTeam {
  id: string;
  name: string;
  short: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  players: number;
}

export interface ArchiveScore {
  team: string;
  runs: number;
  wickets: number;
  balls: number;
  superOver: boolean;
}

export interface ArchiveMatch {
  id: string;
  date: string;
  teams: string[];
  stage: string | null;
  number: number | null;
  winner: string | null;
  result: string | null;
  margin: {runs?: number; wickets?: number} | null;
  method: string | null;
  venue: string | null;
  scores: ArchiveScore[];
}

interface ArchiveLeader {
  name: string;
  teams: string[];
  runs: number;
  wickets: number;
}

export interface ArchiveSeason {
  year: number;
  teams: ArchiveTeam[];
  matches: ArchiveMatch[];
  final: string;
  champion: string;
  runnerUp: string;
  battingLeaders: ArchiveLeader[];
  bowlingLeaders: ArchiveLeader[];
}

export interface ArchivePlayer {
  person: string;
  name: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  highest: number;
  wickets: number;
  conceded: number;
  delivered: number;
  catches: number;
  stumpings: number;
}

export interface Dismissal {
  kind: string;
  bowler: string | null;
  fielders: string[];
}

export interface InningsCard {
  score: ArchiveScore;
  batting: Array<{name: string; runs: number; balls: number; fours: number; sixes: number; dismissal?: Dismissal}>;
  bowling: Array<{name: string; balls: number; maidens: number; runs: number; wickets: number}>;
  extras: Partial<Record<"byes" | "legbyes" | "noballs" | "wides" | "penalty", number>>;
  dismissals: Array<{name: string; runs: number; balls: number}>;
  overs: Array<{over: number; runs: number; wickets: number}>;
  target: {runs: number; overs: number} | null;
}

interface Scorecard {
  innings: InningsCard[];
  ballsPerOver: number;
  city: string | null;
  toss: {winner: string; decision: "bat" | "field"};
  playerOfMatch: string[];
  lineups: Record<string, string[]>;
}

export const archiveSeasons: ArchiveSeason[] = history;
export const archiveByYear = new Map(archiveSeasons.map((season) => [String(season.year), season]));
export const archiveTeams = new Map(archiveSeasons.flatMap((season) => season.teams.map((team) => [team.id, team])));
export const archiveMatchCount = archiveSeasons.reduce((total, season) => total + season.matches.length, 0);

const seasonDateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});

export function archiveDate(date: string) {
  return seasonDateFormat.format(new Date(date));
}

export function oversText(balls: number, ballsPerOver = 6) {
  return `${Math.floor(balls / ballsPerOver)}.${balls % ballsPerOver}`;
}

export function archiveResult(match: ArchiveMatch) {
  if (!match.winner) return match.result === "tie" ? "Match tied" : "No result";
  const team = archiveTeams.get(match.winner)!.name;
  if (match.result === "tie") return `${team} won in the Super Over`;
  for (const unit of ["runs", "wickets"] as const) {
    const margin = match.margin?.[unit];
    if (margin !== undefined) {
      const method = match.method === "D/L" ? "DLS" : match.method;
      return `${team} won by ${margin} ${margin === 1 ? unit.slice(0, -1) : unit}${method ? ` (${method})` : ""}`;
    }
  }
  return `${team} won`;
}

export function archiveMatchHref(year: number, match: ArchiveMatch) {
  return `/seasons/${year}/match/${match.id}`;
}

export function archiveMatchLabel(match: ArchiveMatch) {
  return match.stage ?? (match.number ? `Match ${match.number}` : "League match");
}

let seasonPlayers: Record<string, ArchivePlayer[]> | undefined;

export function getSeasonPlayers(team: ArchiveTeam) {
  seasonPlayers ??= JSON.parse(readFileSync(join(process.cwd(), "data", "ipl-season-players.json"), "utf8"));
  return seasonPlayers![team.id];
}

// The 19 archive files are immutable for the lifetime of a build. Load each only on first use.
const scorecardsByYear = new Map<number, Record<string, Scorecard>>();

export function getScorecard(year: number, match: ArchiveMatch): Scorecard {
  let scorecards = scorecardsByYear.get(year);
  if (!scorecards) {
    const file = join(process.cwd(), "data", "ipl-scorecards", `${year}.json`);
    scorecards = JSON.parse(readFileSync(file, "utf8")) as Record<string, Scorecard>;
    scorecardsByYear.set(year, scorecards);
  }
  return scorecards[match.id];
}
