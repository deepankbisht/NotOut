import {
  baselines, canBowl, maxOverseas, playersById, randomFor, squadsById,
  type Lineup, type Player,
} from "./draft";
import {
  emptyImpact, expectedRuns, pressureForBall,
  type MatchImpact, type Rating,
} from "./ratings";

export const rulesVersion = "ipl-v1";
export const stages = ["League stage", "Eliminator", "Qualifier 2", "Runner-up", "Champion"] as const;
type Stage = (typeof stages)[number];

type Team = {id: string; label: string; players: Player[]; keeper: string};
type Random = () => number;
type LeagueEntry = {
  team: Team; played: number; wins: number; points: number;
  forRuns: number; forBalls: number; againstRuns: number; againstBalls: number;
};
const bowlingRotation = [0, 1, 0, 1, 2, 3, 4, 2, 3, 4, 2, 3, 4, 2, 3, 4, 0, 1, 0, 1];

export interface Performance {
  id: string;
  name: string;
  faced: number;
  runs: number;
  out: boolean;
  balls: number;
  conceded: number;
  wickets: number;
  dots: number;
  catches: number;
  stumpings: number;
  runOuts: number;
}
type LivePerformance = Performance & {impact: MatchImpact};
export type Points = {bat: number; bowl: number; field: number; captain: number; total: number};

export interface Innings {
  runs: number;
  wickets: number;
  balls: number;
  overs: number[];
  highlights?: {ball: string; text: string; kind: "wicket" | "six" | "milestone"}[];
}
export interface Match {
  stage: string;
  opponent: string;
  ours: Innings;
  theirs: Innings;
  result: "Won" | "Lost" | "Tied";
  margin: string;
  battingFirst?: "ours" | "theirs";
  stats: (Performance & {rating?: Rating | null; points: Points})[];
  teamRating?: number;
  points: number;
}
export type SeasonPlayerRating = {id: string; name: string; gamesRated: number; rating: Rating | null};

export interface RunResult {
  name: string;
  lineup: Lineup;
  stage: Stage;
  stageRank: number;
  matches: Match[];
  wins: number;
  leagueWins?: number;
  teamRating?: number;
  playerRatings?: SeasonPlayerRating[];
  averagePoints: number;
  standings: {team: string; played: number; wins: number; points: number; nrr: number; yours?: boolean}[];
}

function newScorecard(team: Team) {
  return new Map(team.players.map((player) => [player.id, {
    id: player.id, name: player.name, faced: 0, runs: 0, out: false, balls: 0,
    conceded: 0, wickets: 0, dots: 0, catches: 0, stumpings: 0, runOuts: 0, impact: emptyImpact(),
  } satisfies LivePerformance]));
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function distribution(player: Player, discipline: "batting" | "bowling", phase: number) {
  const counts = player[discipline][phase];
  const exposure = sum(counts);
  const league = baselines[player.year][phase];
  const leagueBalls = sum(league);
  return counts.map((count, index) => (count + 36 * league[index] / leagueBalls) / (exposure + 36));
}

function drawOutcome(batter: Player, bowler: Player, phase: number, random: Random) {
  const batting = distribution(batter, "batting", phase);
  const bowling = distribution(bowler, "bowling", phase);
  const chance = random();
  let cumulative = 0;
  for (let outcome = 0; outcome < 7; outcome++) {
    cumulative += batting[outcome] * 0.53 + bowling[outcome] * 0.47;
    if (chance < cumulative) return outcome;
  }
  return 7;
}

function bowlingOrder(team: Team) {
  const ranked = team.players.filter(canBowl).sort((a, b) => {
    const strength = (p: Player) => (p.wickets * 25 - p.conceded + p.delivered * 1.25) / (p.delivered + 48);
    return strength(b) - strength(a);
  }).slice(0, 5);
  const power = [...ranked].sort((a, b) => sum(b.bowling[0]) - sum(a.bowling[0])).slice(0, 2);
  const middle = ranked.filter((player) => !power.includes(player));
  return [...power, ...middle];
}

function selectFielder(fielders: Player[], random: Random) {
  const weight = (fielder: Player) => 0.2 + fielder.catches / fielder.matches;
  let pick = random() * fielders.reduce((total, fielder) => total + weight(fielder), 0);
  return fielders.find((fielder) => {
    pick -= weight(fielder);
    return pick <= 0;
  }) ?? fielders[0];
}

function innings(
  batting: Team, bowling: Team, battingStats: Map<string, LivePerformance>, bowlingStats: Map<string, LivePerformance>,
  random: Random, target = Infinity, length = 120,
): Innings {
  const order = bowlingOrder(bowling);
  const superOver = length === 6;
  const wicketLimit = superOver ? 2 : 10;
  let striker = 0;
  let nonStriker = 1;
  let nextBatter = 2;
  let runs = 0;
  let wickets = 0;
  let balls = 0;
  const overs: number[] = [];
  const highlights: NonNullable<Innings["highlights"]> = [];
  while (balls < length && wickets < wicketLimit && runs < target) {
    const over = Math.floor(balls / 6);
    const phase = over < 6 ? 0 : over < 16 ? 1 : 2;
    const batter = batting.players[striker];
    // Rotate five bowlers, with the new-ball pair returning for two of the last four overs.
    const bowler = order[bowlingRotation[over]];
    const bat = battingStats.get(batter.id)!;
    const bowl = bowlingStats.get(bowler.id)!;
    const pressure = pressureForBall(phase, target - runs, length - balls, wicketLimit - wickets);
    const expected = (expectedRuns(batter.year, phase) + expectedRuns(bowler.year, phase)) / 2;
    overs[over] ??= 0;

    if (random() < (bowler.wides + 1.5) / (bowler.delivered + 36)) {
      runs++;
      bowl.conceded++;
      bowl.impact.bowlingValue -= pressure;
      overs[over]++;
      continue;
    }

    const outcome = drawOutcome(batter, bowler, phase, random);
    balls++;
    bat.faced++;
    bowl.balls++;
    bat.impact.expectedBatRuns += expected;
    bowl.impact.expectedBowlRuns += expected;
    const ball = `${over}.${(balls - 1) % 6 + 1}`;
    if (outcome === 7) {
      // A set batter or a top-order wicket costs more than a tail-end wicket.
      const wicketValue = 3.7 + (10 - striker) * .48 + Math.min(55, bat.runs) * .045;
      bat.impact.battingValue -= (expected + wicketValue) * pressure;
      bowl.impact.bowlingValue += expected * pressure;
      wickets++;
      bowl.dots++;
      bat.out = true;
      striker = nextBatter++;
      const dismissal = random();
      if (dismissal < 0.035) {
        const fielder = selectFielder(bowling.players, random);
        const fielding = bowlingStats.get(fielder.id)!;
        fielding.runOuts++;
        fielding.impact.fieldingValue += wicketValue * pressure * .7;
        highlights.push({ball, text: `${batter.name} run out by ${fielder.name}`, kind: "wicket"});
      } else {
        bowl.wickets++;
        bowl.impact.bowlingValue += wicketValue * pressure * .82;
        bowl.impact.pressureValue += wicketValue * (pressure - .7);
        highlights.push({ball, text: `${bowler.name} dismisses ${batter.name}`, kind: "wicket"});
        if (dismissal < 0.08) {
          const fielding = bowlingStats.get(bowling.keeper)!;
          fielding.stumpings++;
          fielding.impact.fieldingValue += wicketValue * pressure * .58;
        } else if (dismissal < 0.68) {
          const catcher = selectFielder(bowling.players.filter((player) => player.id !== bowler.id), random);
          const fielding = bowlingStats.get(catcher.id)!;
          fielding.catches++;
          fielding.impact.fieldingValue += wicketValue * pressure * .4;
        }
      }
    } else {
      runs += outcome;
      overs[over] += outcome;
      bat.runs += outcome;
      bat.impact.battingValue += (outcome - expected) * pressure;
      bowl.impact.bowlingValue += (expected - outcome) * pressure;
      bat.impact.pressureValue += Math.max(0, outcome - expected) * (pressure - .7);
      bowl.impact.pressureValue += Math.max(0, expected - outcome) * (pressure - .7);
      if (outcome === 6) highlights.push({ball, text: `${batter.name} hits a six`, kind: "six"});
      const milestone = [50, 100].find((score) => bat.runs >= score && bat.runs - outcome < score);
      if (milestone) highlights.push({ball, text: `${batter.name} reaches ${milestone}`, kind: "milestone"});
      bowl.conceded += outcome;
      if (outcome === 0) bowl.dots++;
      if (outcome % 2) [striker, nonStriker] = [nonStriker, striker];
    }
    if (balls % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  }
  return {runs, wickets, balls, overs, highlights};
}

export function performancePoints(stat: Performance, isCaptain: boolean): Points {
  const milestone = stat.runs >= 100 ? 16 : stat.runs >= 50 ? 8 : stat.runs >= 30 ? 4 : 0;
  const economy = stat.conceded * 6 / stat.balls;
  const economyPoints = stat.balls < 12 ? 0 : economy <= 6 ? 6 : economy >= 10 ? -4 : 0;
  const bat = stat.runs + milestone;
  const bowl = stat.wickets * 25 + stat.dots + economyPoints;
  const field = (stat.catches + stat.runOuts) * 8 + stat.stumpings * 12;
  const captain = isCaptain ? (bat + bowl + field) * 0.5 : 0;
  return {bat, bowl, field, captain, total: bat + bowl + field + captain};
}

function play(first: Team, second: Team, key: string, knockout: boolean) {
  const random = randomFor(rulesVersion + key);
  const a = newScorecard(first);
  const b = newScorecard(second);
  const firstBats = random() >= 0.5;
  const batting = firstBats ? first : second;
  const bowling = firstBats ? second : first;
  const battingStats = firstBats ? a : b;
  const bowlingStats = firstBats ? b : a;
  const opening = innings(batting, bowling, battingStats, bowlingStats, random);
  const chase = innings(bowling, batting, bowlingStats, battingStats, random, opening.runs + 1);
  const aInnings = firstBats ? opening : chase;
  const bInnings = firstBats ? chase : opening;
  let winner: string | null;
  let margin: string;
  if (opening.runs === chase.runs) {
    winner = null;
    margin = "Scores level";
    if (knockout) {
      for (let attempt = 0; attempt < 3 && !winner; attempt++) {
        const one = innings(first, second, newScorecard(first), newScorecard(second), random, Infinity, 6);
        const two = innings(second, first, newScorecard(second), newScorecard(first), random, one.runs + 1, 6);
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
  return {a: aInnings, b: bInnings, stats: a, winner, margin, firstBats};
}

const benchmarkIds = ["mi-2020", "csk-2018", "srh-2019", "dc-2020", "kkr-2018"];

function benchmarkTeam(squadId: string): Team {
  const squad = squadsById.get(squadId)!;
  const players: Player[] = [];
  const batting = [...squad.players].sort((a, b) => b.runs / b.matches - a.runs / a.matches);
  function add(candidates: Player[], count: number) {
    for (const candidate of candidates) {
      if (!count) return;
      if (players.includes(candidate) || (candidate.overseas && players.filter((p) => p.overseas).length >= maxOverseas)) continue;
      players.push(candidate);
      count--;
    }
  }
  add(batting.filter((player) => player.role === "WK"), 1);
  const keeper = players[0].id;
  add(squad.players.filter(canBowl).sort((a, b) => b.wickets - a.wickets), 5);
  add(batting, 11 - players.length);
  return {id: squad.id, label: `${squad.short} ${squad.year}`, players: players.sort((a, b) => a.order - b.order), keeper};
}

export function simulateTournament(lineup: Lineup): RunResult {
  const ourId = "drafted-xi";
  const ours = {id: ourId, label: lineup.name, keeper: lineup.keeper, players: lineup.ids.map((id) => playersById.get(id)!)};
  const teams = [ours, ...benchmarkIds.map(benchmarkTeam)];
  const table = new Map<string, LeagueEntry>(teams.map((team) => [team.id, {
    team, played: 0, wins: 0, points: 0, forRuns: 0, forBalls: 0, againstRuns: 0, againstBalls: 0,
  }]));
  const matches: Match[] = [];

  function fixture(a: Team, b: Team, stage: string, league: boolean, higherSeed = a.id) {
    const oursPlays = a.id === ourId || b.id === ourId;
    const [first, second] = b.id === ourId ? [b, a] : [a, b];
    const game = play(first, second, stage + first.id + second.id, !league);
    // If all Super Overs tie, use the higher league seed even when our XI bats first in the scorecard.
    if (game.margin === "Higher league seed") game.winner = higherSeed;
    if (oursPlays) {
      const stats = [...game.stats.values()].map((stat) => ({
        ...stat, points: performancePoints(stat, stat.id === lineup.captain),
      }));
      matches.push({
        stage, opponent: second.label, ours: game.a, theirs: game.b,
        result: game.winner === ourId ? "Won" : game.winner ? "Lost" : "Tied",
        margin: game.margin, battingFirst: game.firstBats ? "ours" : "theirs", stats, points: sum(stats.map((stat) => stat.points.total)),
      });
    }
    if (league) {
      const aStats = table.get(first.id)!;
      const bStats = table.get(second.id)!;
      for (const [entry, own, other] of [[aStats, game.a, game.b], [bStats, game.b, game.a]] as const) {
        entry.played++;
        entry.forRuns += own.runs;
        entry.forBalls += own.wickets === 10 ? 120 : own.balls;
        entry.againstRuns += other.runs;
        entry.againstBalls += other.wickets === 10 ? 120 : other.balls;
        entry.wins += Number(game.winner === entry.team.id);
        entry.points += game.winner === entry.team.id ? 2 : game.winner === null ? 1 : 0;
      }
    }
    return game.winner === first.id ? first : second;
  }

  for (let a = 0; a < teams.length; a++) {
    for (let b = a + 1; b < teams.length; b++) fixture(teams[a], teams[b], "League stage", true);
  }
  const nrr = (entry: LeagueEntry) =>
    6 * (entry.forRuns / entry.forBalls - entry.againstRuns / entry.againstBalls);
  const standings = [...table.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || nrr(b) - nrr(a));
  const [first, second, third, fourth] = standings.map((entry) => entry.team);
  const qualifier = fixture(first, second, "Qualifier 1", false);
  const secondChance = qualifier.id === first.id ? second : first;
  const eliminator = fixture(third, fourth, "Eliminator", false);
  const secondFinalist = fixture(secondChance, eliminator, "Qualifier 2", false);
  const higherFinalSeed = standings.find(({team}) => team === qualifier || team === secondFinalist)!.team.id;
  const champion = fixture(qualifier, secondFinalist, "Final", false, higherFinalSeed);

  const last = matches.at(-1)!;
  const stage = champion.id === ourId ? "Champion" : last.stage === "Final" ? "Runner-up"
    : last.stage === "Qualifier 2" ? "Qualifier 2" : last.stage === "Eliminator" ? "Eliminator" : "League stage";
  return {
    name: lineup.name, lineup, stage, stageRank: stages.indexOf(stage), matches,
    averagePoints: Math.round(sum(matches.map((match) => match.points)) / matches.length * 10) / 10,
    wins: matches.filter((match) => match.result === "Won").length,
    standings: standings.map((entry) => ({
      team: entry.team.label, played: entry.played, wins: entry.wins, points: entry.points, nrr: nrr(entry),
    })),
  };
}
