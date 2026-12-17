import profiles from "../data/ipl.json";
import {canBowl, defaultBowlingOrder, playersById, randomFor, type Lineup} from "./draft";
import {drawOpponents, historicalBaselines, type FixturePlayer} from "./opponents";
import {lineupRating, playerRatings, roundTeamRating, teamMatchRating, type Rating} from "./ratings";
import {eliteOpponentStrength, leagueVersion, qualifyingWins} from "./rules";

type Stage = "League stage" | "Semifinal" | "Runner-up" | "Champion" | "Eliminator" | "Qualifier 2";

type Team = {id: string; label: string; players: FixturePlayer[]; keeper: string; bowlingOrder?: FixturePlayer[]; strength?: number};
type Random = () => number;
type LeagueEntry = {
  team: Team; played: number; wins: number;
  forRuns: number; forBalls: number; againstRuns: number; againstBalls: number;
};
const bowlingRotation = [0, 1, 0, 1, 2, 3, 4, 2, 3, 4, 2, 3, 4, 2, 3, 4, 0, 1, 0, 1];
const outcomeTilt = [-1, .15, .65, .8, 1.15, 1.35, 1.6, -2.3];

export interface Performance {
  id: string;
  name: string;
  batted?: boolean;
  faced: number;
  runs: number;
  fours?: number;
  sixes?: number;
  out: boolean;
  dismissal?: string;
  balls: number;
  conceded: number;
  wickets: number;
  maidens?: number;
  wides?: number;
  firstBowlingOver?: number;
  dots: number;
  catches: number;
  stumpings: number;
  runOuts: number;
}
type RecordedPerformance = Performance & Required<Pick<Performance, "fours" | "sixes" | "maidens" | "wides">>;
type LegacyPoints = {bat: number; bowl: number; field: number; captain: number; total: number};
export type Delivery = number | "wicket" | "wide";

export interface Innings {
  runs: number;
  wickets: number;
  balls: number;
  overs: number[];
  deliveries?: Delivery[];
  highlights?: {ball: string; text: string; kind: "wicket" | "six" | "milestone"}[];
}
export interface SuperOver {
  ours: Innings;
  theirs: Innings;
  stats?: Performance[];
  opponentStats?: Performance[];
}
export interface Match {
  stage: string;
  opponent: string;
  opponentStrength?: number;
  ours: Innings;
  theirs: Innings;
  superOvers?: SuperOver[];
  result: "Won" | "Lost" | "Tied";
  margin: string;
  battingFirst?: "ours" | "theirs";
  stats: (Performance & {rating?: Rating | null; points?: LegacyPoints})[];
  opponentStats?: Performance[];
  opponentKeeper?: string;
  teamRating?: number;
  points?: number;
}
type RatedMatch = Match & {teamRating: number; stats: (Performance & {rating: Rating | null})[]};
export type SeasonPlayerRating = {id: string; name: string; gamesRated: number; rating: Rating | null};

export interface RunResult {
  name: string;
  lineup: Lineup;
  stage: Stage;
  matches: Match[];
  wins: number;
  leagueWins?: number;
  teamRating?: number;
  playerRatings?: SeasonPlayerRating[];
  averagePoints?: number;
  standings: {team: string; played: number; wins: number; nrr: number; yours?: boolean}[];
}
export interface RatedRun extends RunResult {
  leagueWins: number;
  teamRating: number;
  playerRatings: SeasonPlayerRating[];
}

function newScorecard(team: Team): Map<string, RecordedPerformance> {
  return new Map(team.players.map((player) => [player.id, {
    id: player.id, name: player.name, faced: 0, runs: 0, fours: 0, sixes: 0, out: false,
    balls: 0, conceded: 0, wickets: 0, maidens: 0, wides: 0, dots: 0, catches: 0, stumpings: 0, runOuts: 0,
  }]));
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

const phaseRates = Object.fromEntries(Object.entries(historicalBaselines).map(([year, phases]) => [
  year, phases.map((counts) => counts.map((count) => count / sum(counts))),
]));
const simulationPlayers = new Map(profiles.squads.flatMap(({players, year}) => players.map((raw) =>
  [raw.id, {...raw, year, bowls: canBowl(playersById.get(raw.id)!)}] as const)));
const distributions = new WeakMap<FixturePlayer, Record<"batting" | "bowling", number[][]>>();

function distribution(player: FixturePlayer, discipline: "batting" | "bowling", phase: number) {
  let cached = distributions.get(player);
  if (!cached) {
    const blend = (rows: number[][]) => rows.map((counts, p) => {
      const exposure = sum(counts);
      return counts.map((count, i) => (count + 36 * phaseRates[player.year][p][i]) / (exposure + 36));
    });
    cached = {batting: blend(player.batting), bowling: blend(player.bowling)};
    distributions.set(player, cached);
  }
  return cached[discipline][phase];
}

function drawOutcome(batter: FixturePlayer, bowler: FixturePlayer, phase: number, random: Random, advantage: number) {
  const batting = distribution(batter, "batting", phase);
  const bowling = distribution(bowler, "bowling", phase);
  const odds = batting.map((value, index) => (value * .53 + bowling[index] * .47)
    * (1 + outcomeTilt[index] * advantage));
  let chance = random() * sum(odds);
  for (let outcome = 0; outcome < 7; outcome++) {
    chance -= odds[outcome];
    if (chance < 0) return outcome;
  }
  return 7;
}

function selectFielder(fielders: FixturePlayer[], random: Random) {
  const weight = (fielder: FixturePlayer) => 0.2 + fielder.catches / fielder.matches;
  let pick = random() * fielders.reduce((total, fielder) => total + weight(fielder), 0);
  return fielders.find((fielder) => {
    pick -= weight(fielder);
    return pick <= 0;
  }) ?? fielders[0];
}

function innings(
  batting: Team, bowling: Team, battingStats: Map<string, RecordedPerformance>, bowlingStats: Map<string, RecordedPerformance>,
  random: Random, advantage: number, target = Infinity, length = 120,
): Innings {
  const order = bowling.bowlingOrder ?? defaultBowlingOrder(bowling.players.filter((player) => player.bowls));
  const superOver = length === 6;
  const wicketLimit = superOver ? 2 : 10;
  let striker = 0;
  let nonStriker = 1;
  let nextBatter = 2;
  let runs = 0;
  let wickets = 0;
  let balls = 0;
  const overs: number[] = [];
  const deliveries: Delivery[] = [];
  const highlights: NonNullable<Innings["highlights"]> = [];
  while (balls < length && wickets < wicketLimit && runs < target) {
    const over = Math.floor(balls / 6);
    const phase = over < 6 ? 0 : over < 16 ? 1 : 2;
    const batter = batting.players[striker];
    // The opening pair bowl the first four overs and the last four overs.
    const bowler = order[bowlingRotation[over]];
    const bat = battingStats.get(batter.id)!;
    const bowl = bowlingStats.get(bowler.id)!;
    bat.batted = true;
    bowl.firstBowlingOver ??= over;
    battingStats.get(batting.players[nonStriker].id)!.batted = true;
    overs[over] ??= 0;

    if (random() < (bowler.wides + 1.5) / (bowler.delivered + 36)) {
      runs++;
      bowl.conceded++;
      bowl.wides++;
      overs[over]++;
      deliveries.push("wide");
      continue;
    }

    const outcome = drawOutcome(batter, bowler, phase, random, advantage);
    deliveries.push(outcome === 7 ? "wicket" : outcome);
    balls++;
    bat.faced++;
    bowl.balls++;
    const ball = `${over}.${(balls - 1) % 6 + 1}`;
    if (outcome === 7) {
      wickets++;
      bowl.dots++;
      bat.out = true;
      striker = nextBatter++;
      const dismissal = random();
      if (dismissal < 0.035) {
        const fielder = selectFielder(bowling.players, random);
        const fielding = bowlingStats.get(fielder.id)!;
        fielding.runOuts++;
        bat.dismissal = `run out (${fielder.name})`;
        highlights.push({ball, text: `${batter.name} run out by ${fielder.name}`, kind: "wicket"});
      } else {
        bowl.wickets++;
        bat.dismissal = `Dismissed by ${bowler.name}`;
        highlights.push({ball, text: `${bowler.name} dismisses ${batter.name}`, kind: "wicket"});
        if (dismissal < 0.08) {
          const fielding = bowlingStats.get(bowling.keeper)!;
          fielding.stumpings++;
          bat.dismissal = `st ${fielding.name} b ${bowler.name}`;
        } else if (dismissal < 0.68) {
          const catcher = selectFielder(bowling.players.filter((player) => player.id !== bowler.id), random);
          const fielding = bowlingStats.get(catcher.id)!;
          fielding.catches++;
          bat.dismissal = `c ${catcher.name} b ${bowler.name}`;
        }
      }
    } else {
      runs += outcome;
      overs[over] += outcome;
      bat.runs += outcome;
      bat.fours += Number(outcome === 4);
      bat.sixes += Number(outcome === 6);
      if (outcome === 6) highlights.push({ball, text: `${batter.name} hits a six`, kind: "six"});
      const milestone = [50, 100].find((score) => bat.runs >= score && bat.runs - outcome < score);
      if (milestone) highlights.push({ball, text: `${batter.name} reaches ${milestone}`, kind: "milestone"});
      bowl.conceded += outcome;
      if (outcome === 0) bowl.dots++;
      if (outcome % 2) [striker, nonStriker] = [nonStriker, striker];
    }
    if (balls % 6 === 0) {
      if (overs[over] === 0) bowl.maidens++;
      [striker, nonStriker] = [nonStriker, striker];
    }
  }
  return {runs, wickets, balls, overs, deliveries, highlights};
}

function play(first: Team, second: Team, key: string, stage: string) {
  const random = randomFor(leagueVersion + key);
  const knockout = stage !== "League stage";
  const playoffEdge = (team: Team) => {
    const strength = team.strength ?? 0;
    return knockout && strength >= eliteOpponentStrength
      ? .042 + (strength - eliteOpponentStrength) * .003 + (stage === "Final" ? .012 : 0)
      : 0;
  };
  const firstEdge = playoffEdge(first) - playoffEdge(second);
  const a = newScorecard(first);
  const b = newScorecard(second);
  const firstBats = random() >= 0.5;
  const batting = firstBats ? first : second;
  const bowling = firstBats ? second : first;
  const battingStats = firstBats ? a : b;
  const bowlingStats = firstBats ? b : a;
  const battingEdge = firstBats ? firstEdge : -firstEdge;
  const opening = innings(batting, bowling, battingStats, bowlingStats, random, battingEdge);
  const chase = innings(bowling, batting, bowlingStats, battingStats, random, -battingEdge, opening.runs + 1);
  const aInnings = firstBats ? opening : chase;
  const bInnings = firstBats ? chase : opening;
  const superOvers: SuperOver[] = [];
  let winner: string | null;
  let margin: string;
  if (opening.runs === chase.runs) {
    winner = null;
    margin = "Scores level";
    if (knockout) {
      for (let attempt = 0; attempt < 3 && !winner; attempt++) {
        const stats = newScorecard(first);
        const opponentStats = newScorecard(second);
        const one = innings(first, second, stats, opponentStats, random, firstEdge, Infinity, 6);
        const two = innings(second, first, opponentStats, stats, random, -firstEdge, one.runs + 1, 6);
        superOvers.push({ours: one, theirs: two, stats: [...stats.values()], opponentStats: [...opponentStats.values()]});
        if (one.runs !== two.runs) winner = one.runs > two.runs ? first.id : second.id;
      }
      margin = winner ? "Super Over" : "Higher league seed";
      winner ??= first.id;
    }
  } else if (opening.runs > chase.runs) {
    const runs = opening.runs - chase.runs;
    winner = batting.id;
    margin = `${runs} ${runs === 1 ? "run" : "runs"}`;
  } else {
    const wickets = 10 - chase.wickets;
    winner = bowling.id;
    margin = `${wickets} ${wickets === 1 ? "wicket" : "wickets"}`;
  }
  return {a: aInnings, b: bInnings, stats: a, opponentStats: b, winner, margin, firstBats, superOvers};
}

const ballsForRate = (innings: Innings) => innings.wickets === 10 ? 120 : innings.balls;

export function scoreTournament(lineup: Lineup, matches: Match[]) {
  const contribution = lineupRating(lineup);
  const ratedMatches: RatedMatch[] = matches.map((match) => {
    const netRate = 6 * (match.ours.runs / Math.max(1, ballsForRate(match.ours))
      - match.theirs.runs / Math.max(1, ballsForRate(match.theirs)));
    return {
      ...match,
      stats: match.stats.map((stat) => ({...stat, rating: playerRatings.get(stat.id) ?? null})),
      teamRating: teamMatchRating(contribution, netRate, match.result),
    };
  });
  const seasonRatings: SeasonPlayerRating[] = (matches[0]?.stats ?? []).map(({id, name}) => ({
    id, name, gamesRated: playersById.get(id)?.matches ?? 0, rating: playerRatings.get(id) ?? null,
  }));
  return {
    matches: ratedMatches,
    teamRating: roundTeamRating(sum(ratedMatches.map((match) => match.teamRating)) / Math.max(1, ratedMatches.length)),
    playerRatings: seasonRatings,
  };
}

// Each worker can reuse the 91 opponent-only league games for the current day.
// No drafted XI, user name or playoff result enters this cache.
type OpponentTable = Map<string, LeagueEntry>;
let dailyOpponents: {seed: string; rows: OpponentTable} | undefined;

export function simulateTournament(lineup: Lineup, seed: string, reuseDaily = false): RatedRun {
  const ourId = "drafted-xi";
  const players = lineup.ids.map((id) => simulationPlayers.get(id)!);
  const bowlingOrder = lineup.bowlingOrder
    ? lineup.bowlingOrder.map((id) => players.find((player) => player.id === id)!)
    : defaultBowlingOrder(players.filter((player) => player.bowls));
  const ours: Team = {
    id: ourId, label: lineup.name, keeper: lineup.keeper,
    players, bowlingOrder,
  };
  const teams: Team[] = [ours, ...drawOpponents(seed)];
  const table = new Map<string, LeagueEntry>(teams.map((team) => [team.id, {
    team, played: 0, wins: 0, forRuns: 0, forBalls: 0, againstRuns: 0, againstBalls: 0,
  }]));
  const matches: Match[] = [];

  function fixture(a: Team, b: Team, stage: string) {
    const league = stage === "League stage";
    const oursPlays = a.id === ourId || b.id === ourId;
    const [first, second] = b.id === ourId ? [b, a] : [a, b];
    const game = play(first, second, `/${seed}/${stage}/${first.id}/${second.id}`, stage);
    // If all Super Overs tie, use the higher league seed even when our XI bats first in the scorecard.
    if (game.margin === "Higher league seed") game.winner = a.id;
    if (oursPlays) {
      const result = game.winner === ourId ? "Won" : game.winner ? "Lost" : "Tied";
      matches.push({
        stage, opponent: second.label, opponentStrength: second.strength, ours: game.a, theirs: game.b, result,
        superOvers: game.superOvers.length ? game.superOvers : undefined,
        margin: game.margin, battingFirst: game.firstBats ? "ours" : "theirs",
        stats: [...game.stats.values()], opponentStats: [...game.opponentStats.values()], opponentKeeper: second.keeper,
      });
    }
    if (league) {
      const aStats = table.get(first.id)!;
      const bStats = table.get(second.id)!;
      for (const [entry, own, other] of [[aStats, game.a, game.b], [bStats, game.b, game.a]] as const) {
        entry.played++;
        entry.forRuns += own.runs;
        entry.forBalls += ballsForRate(own);
        entry.againstRuns += other.runs;
        entry.againstBalls += ballsForRate(other);
        entry.wins += Number(game.winner === entry.team.id);
      }
    }
    return game.winner === first.id ? first : second;
  }

  if (reuseDaily && dailyOpponents?.seed === seed) {
    for (const [id, row] of dailyOpponents.rows) table.set(id, {...row});
  } else {
    for (let a = 1; a < teams.length; a++) {
      for (let b = a + 1; b < teams.length; b++) fixture(teams[a], teams[b], "League stage");
    }
    if (reuseDaily) {
      const rows = new Map<string, LeagueEntry>();
      for (const [id, row] of table) if (id !== ourId) rows.set(id, {...row});
      dailyOpponents = {seed, rows};
    }
  }
  for (const opponent of teams.slice(1)) fixture(ours, opponent, "League stage");
  const nrr = (entry: LeagueEntry) =>
    6 * (entry.forRuns / entry.forBalls - entry.againstRuns / entry.againstBalls);
  const standings = [...table.values()].sort((a, b) => b.wins - a.wins || nrr(b) - nrr(a));
  const leagueWins = table.get(ourId)!.wins;
  let stage: Stage = "League stage";
  if (leagueWins >= qualifyingWins) {
    // The eight-win threshold guarantees a spot, even when more than four teams reach it.
    const topOpponents = standings.filter(({team}) => (team.strength ?? 0) >= eliteOpponentStrength).slice(0, 3);
    const seeds = standings.filter((entry) => entry.team === ours || topOpponents.includes(entry)).map(({team}) => team);
    const firstFinalist = fixture(seeds[0], seeds[3], "Semifinal");
    const secondFinalist = fixture(seeds[1], seeds[2], "Semifinal");
    stage = "Semifinal";
    if (firstFinalist === ours || secondFinalist === ours) {
      const finalists = seeds.filter((team) => team === firstFinalist || team === secondFinalist);
      stage = fixture(finalists[0], finalists[1], "Final") === ours ? "Champion" : "Runner-up";
    }
  }
  return {
    name: lineup.name, lineup: {...lineup, bowlingOrder: bowlingOrder.map((player) => player.id)}, stage, leagueWins,
    ...scoreTournament(lineup, matches),
    wins: matches.filter((match) => match.result === "Won").length,
    standings: standings.map((entry) => ({
      team: entry.team.label, played: entry.played, wins: entry.wins, nrr: nrr(entry),
      yours: entry.team === ours,
    })),
  };
}
