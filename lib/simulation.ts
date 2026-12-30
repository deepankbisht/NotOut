import {bowlingPlans, type BowlingPlan} from "./bowling-plan";
import profiles from "../data/ipl.json";
import {canBowl, defaultBowlingOrder, playersById, randomFor, type Lineup, type Player} from "./draft";
import {drawConditions, historicalPair, seasonForm} from "./match-history";
import {battingEdge, bowlerWeight, captainInfluence, chasePressure, deliveryWeights, drawDelivery, matchupEdge,
  momentumAfter, samplePrior, type Conditions} from "./match-model";
import {drawOpponents, historicalBaselines, type FixturePlayer} from "./opponents";
import {ballsForRate, lineupRating, matchNetRate, playerRatings, roundTeamRating, teamMatchRating, type Rating} from "./ratings";
import {bowlingPreferenceMargin, eliteOpponentStrength, leagueVersion, qualifyingWins} from "./rules";

type Stage = "Head-to-head" | "League stage" | "Semifinal" | "Runner-up" | "Champion" | "Eliminator" | "Qualifier 2";

type Team = {id: string; label: string; players: FixturePlayer[]; keeper: string; captain?: string; bowlingOrder?: FixturePlayer[]; bowlingPlan?: BowlingPlan; strength?: number};
type Random = () => number;
type LeagueEntry = {
  team: Team; played: number; wins: number;
  forRuns: number; forBalls: number; againstRuns: number; againstBalls: number;
};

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
  factors?: {
    closeBalls:number; historyBalls:number;
    example?: {batter:string; bowler:string; balls:number; runs:number; wickets:number};
  };
  runs: number;
  wickets: number;
  balls: number;
  overs: number[];
  deliveries?: Delivery[];
  // Indices into the fielding team's scorecard, including incomplete overs.
  overBowlers?: number[];
  highlights?: {ball: string; text: string; kind: "wicket" | "six" | "milestone"}[];
}
export interface SuperOver {
  // Older saved rounds always opened with the drafted XI.
  battingFirst?: "ours" | "theirs";
  ours: Innings;
  theirs: Innings;
  stats?: Performance[];
  opponentStats?: Performance[];
}
export interface Match {
  stage: string;
  conditions?: Conditions;
  bowlingPreferenceMargin?: number;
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
  rival?: Lineup;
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
// Draft picks use complete card IDs. Archive XIs use the Cricsheet person ID.
const bySeason = new Map([...playersById.values()].filter(p=>p.matches).map(p=>[p.year+"-"+p.person,p]));
const cards = new WeakMap<FixturePlayer, Player>();
function card(p: FixturePlayer) {
  let found=cards.get(p);
  if (!found) {
    found=playersById.get(p.id) ?? bySeason.get(p.year+"-"+p.id)!;
    cards.set(p,found);
  }
  return found;
}

function prepareTeam(team: Team, random: Random) {
  let leadership = -Infinity;
  const form = new Map<FixturePlayer, {bat:number; bowl:number}>();
  for(const p of team.players) {
    const profile=card(p);
    // Archive XIs have no designated captain. Use the best available
    // leadership proxy there, and always honour a drafted captain.
    if(!team.captain || team.captain===p.id) {
      leadership=Math.max(leadership,captainInfluence(profile.rating?.impact ?? 60,p.matches));
    }
    const spread=seasonForm(profile);
    form.set(p,{bat:(random()-.5)*spread.bat*.12,bowl:(random()-.5)*spread.bowl*.12});
  }
  return {leadership:Number.isFinite(leadership) ? leadership : 0,form};
}

type InningsFactors = {
  edge:number;
  batting:ReturnType<typeof prepareTeam>;
  bowling:ReturnType<typeof prepareTeam>;
};
const distributions = new WeakMap<FixturePlayer, Record<"batting" | "bowling", number[][]>>();

function distribution(player: FixturePlayer, discipline: "batting" | "bowling", phase: number) {
  let cached = distributions.get(player);
  if (!cached) {
    const blend = (rows: number[][]) => rows.map((counts, p) => {
      const exposure = sum(counts);
      const prior = samplePrior(player.matches,exposure);
      return counts.map((count, i) => (count + prior * phaseRates[player.year][p][i]) / (exposure + prior));
    });
    cached = {batting: blend(player.batting), bowling: blend(player.bowling)};
    distributions.set(player, cached);
  }
  return cached[discipline][phase];
}

function matchup(batter: FixturePlayer, bowler: FixturePlayer, phase: number) {
  const bat=card(batter), bowl=card(bowler);
  const history=historicalPair(bat,bowl);
  return {history, close:bowlerWeight(bat.rating?.overall,bowl.rating?.overall)>.5,
    weights:deliveryWeights(distribution(batter,"batting",phase),distribution(bowler,"bowling",phase),
      bat.rating?.overall,bowl.rating?.overall,matchupEdge(history))};
}

const ballLabels = Array.from({length: 120}, (_, i) => `${Math.floor(i / 6)}.${i % 6 + 1}`);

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
  random: Random, factors: InningsFactors, target = Infinity, tieBreak?: {dismissed: Set<string>; attempt: number},
): Innings {
  const bowlingRotation = bowlingPlans[bowling.bowlingPlan ?? "balanced"].rotation;
  const order = bowling.bowlingOrder ?? defaultBowlingOrder(bowling.players.filter((player) => player.bowls));
  const batters = tieBreak ? batting.players.filter((p) => !tieBreak.dismissed.has(p.id)) : batting.players;
  const length = tieBreak ? 6 : 120;
  const wicketLimit = tieBreak ? 2 : 10;
  const battingRows = batters.map((player) => battingStats.get(player.id)!);
  const bowlingRows = order.map((player) => bowlingStats.get(player.id)!);
  let striker = 0;
  let nonStriker = 1;
  let nextBatter = 2;
  let runs = 0;
  let wickets = 0;
  let balls = 0;
  let partnership = 0;
  let momentum = 0;
  const weights: ReturnType<typeof matchup>[] = [];
  const summary: NonNullable<Innings["factors"]> = {closeBalls:0,historyBalls:0};
  const leadership = factors.batting.leadership - factors.bowling.leadership;
  const overs: number[] = [];
  const overBowlers: number[] = [];
  const deliveries: Delivery[] = [];
  const highlights: NonNullable<Innings["highlights"]> = [];
  while (balls < length && wickets < wicketLimit && runs < target) {
    const over = Math.floor(balls / 6);
    const phase = tieBreak ? 2 : over < 6 ? 0 : over < 16 ? 1 : 2;
    const batter = batters[striker];
    const bowlingIndex = tieBreak ? tieBreak.attempt % 2 : bowlingRotation[over];
    const bowler = order[bowlingIndex];
    const bat = battingRows[striker];
    const bowl = bowlingRows[bowlingIndex];
    bat.batted = true;
    bowl.firstBowlingOver ??= over;
    battingRows[nonStriker].batted = true;
    overs[over] ??= 0;
    overBowlers[over] ??= bowling.players.indexOf(bowler);

    if (random() < (bowler.wides + 1.5) / (bowler.delivered + 36)) {
      runs++;
      partnership++;
      bowl.conceded++;
      bowl.wides++;
      overs[over]++;
      deliveries.push("wide");
      continue;
    }

    // Bound this cache to one innings. A bowler may face either striker
    // across multiple spells, and phases have independent scoring profiles.
    const key=(phase*11+striker)*11+bowlingIndex;
    const odds=weights[key] ??= matchup(batter,bowler,phase);
    if (odds.close) summary.closeBalls++;
    if (odds.history.balls) {
      summary.historyBalls++;
      if (odds.history.balls > (summary.example?.balls ?? 0)) {
        summary.example={batter:batter.name,bowler:bowler.name,...odds.history};
      }
    }
    const pressure=chasePressure(target-runs,length-balls,wickets);
    const form=factors.batting.form.get(batter)!.bat-factors.bowling.form.get(bowler)!.bowl;
    const edge=factors.edge + form + battingEdge(partnership,momentum)
      + leadership*(1+pressure) - pressure*.018;
    const outcome = drawDelivery(odds.weights,edge,pressure,random());
    momentum=momentumAfter(momentum,outcome);
    partnership=outcome===7 ? 0 : partnership+outcome;
    deliveries.push(outcome === 7 ? "wicket" : outcome);
    balls++;
    bat.faced++;
    bowl.balls++;
    const ball = ballLabels[balls - 1];
    if (outcome === 7) {
      wickets++;
      bowl.dots++;
      bat.out = true;
      tieBreak?.dismissed.add(batter.id);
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
      const milestone = bat.runs >= 100 ? 100 : 50;
      if (bat.runs >= milestone && bat.runs - outcome < milestone) {
        highlights.push({ball, text: `${batter.name} reaches ${milestone}`, kind: "milestone"});
      }
      bowl.conceded += outcome;
      if (outcome === 0) bowl.dots++;
      if (outcome % 2) [striker, nonStriker] = [nonStriker, striker];
    }
    if (balls % 6 === 0) {
      if (overs[over] === 0) bowl.maidens++;
      [striker, nonStriker] = [nonStriker, striker];
    }
  }
  return {runs, wickets, balls, overs, overBowlers, deliveries, highlights, factors:summary};
}

function play(first: Team, second: Team, key: string, stage: string) {
  const random = randomFor(leagueVersion + key);
  // Keep the toss, surface, individual form and delivery draws independent.
  const {conditions,surface,chaseEdge} = drawConditions(randomFor("ground/"+leagueVersion+key));
  const formA=prepareTeam(first,randomFor("form/a/"+key));
  const formB=prepareTeam(second,randomFor("form/b/"+key));
  const knockout = stage === "Semifinal" || stage === "Final";
  const playoffEdge = (team: Team) => {
    const strength = team.strength ?? 0;
    return knockout && strength >= eliteOpponentStrength
      ? .042 + (strength - eliteOpponentStrength) * .003 + (stage === "Final" ? .012 : 0)
      : 0;
  };
  const firstEdge = playoffEdge(first) - playoffEdge(second);
  const a = newScorecard(first);
  const b = newScorecard(second);
  const firstBats = (conditions.toss === "ours") === (conditions.decision === "bat");
  const batting = firstBats ? first : second;
  const bowling = firstBats ? second : first;
  const battingStats = firstBats ? a : b;
  const bowlingStats = firstBats ? b : a;
  const factorsA = {batting:formA,bowling:formB,edge:surface+firstEdge};
  const factorsB = {batting:formB,bowling:formA,edge:surface-firstEdge};
  const opening = innings(batting, bowling, battingStats, bowlingStats, random, firstBats ? factorsA : factorsB);
  // Dew arrives in the chase and persists for both sides in any Super Overs.
  factorsA.edge+=chaseEdge;
  factorsB.edge+=chaseEdge;
  const chase = innings(bowling, batting, bowlingStats, battingStats, random, firstBats ? factorsB : factorsA, opening.runs + 1);
  const aInnings = firstBats ? opening : chase;
  const bInnings = firstBats ? chase : opening;
  const superOvers: SuperOver[] = [];
  let winner: string | null;
  let margin: string;
  if (opening.runs === chase.runs) {
    winner = null;
    // IPL Appendix F. Keep dismissal lists separate, as the same historical
    // player can appear on both sides. Never change the regulation figures.
    const dismissedA = new Set<string>();
    const dismissedB = new Set<string>();
    for (let attempt = 0; attempt < 3 && !winner; attempt++) {
      const opens = attempt % 2 === 0 ? !firstBats : firstBats;
      const stats = newScorecard(first);
      const opponentStats = newScorecard(second);
      const batA = (target?: number) => innings(first, second, stats, opponentStats, random, factorsA, target,
        {dismissed: dismissedA, attempt});
      const batB = (target?: number) => innings(second, first, opponentStats, stats, random, factorsB, target,
        {dismissed: dismissedB, attempt});
      const one = opens ? batA() : batB();
      const two = opens ? batB(one.runs + 1) : batA(one.runs + 1);
      const ours = opens ? one : two;
      const theirs = opens ? two : one;
      superOvers.push({battingFirst: opens ? "ours" : "theirs", ours, theirs,
        stats: [...stats.values()], opponentStats: [...opponentStats.values()]});
      if (ours.runs !== theirs.runs) winner = ours.runs > theirs.runs ? first.id : second.id;
    }
    margin = winner ? "Super Over" : knockout ? "Higher league seed" : "Scores level";
  } else if (opening.runs > chase.runs) {
    const runs = opening.runs - chase.runs;
    winner = batting.id;
    margin = `${runs} ${runs === 1 ? "run" : "runs"}`;
  } else {
    const wickets = 10 - chase.wickets;
    winner = bowling.id;
    margin = `${wickets} ${wickets === 1 ? "wicket" : "wickets"}`;
  }
  return {a: aInnings, b: bInnings, stats: a, opponentStats: b, winner, margin, firstBats, superOvers,conditions};
}

export function scoreTournament(lineup: Lineup, matches: Match[]) {
  const contribution = lineupRating(lineup);
  const ratedMatches: RatedMatch[] = matches.map((match) => {
    const netRate = matchNetRate(match.ours, match.theirs);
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

function draftedTeam(lineup: Lineup, id: string) {
  const players = lineup.ids.map((id) => simulationPlayers.get(id)!);
  const bowlingOrder = lineup.bowlingOrder
    ? lineup.bowlingOrder.map((id) => players.find((player) => player.id === id)!)
    : defaultBowlingOrder(players.filter((player) => player.bowls));
  const team = {id, label: lineup.name, captain:lineup.captain, keeper: lineup.keeper, players, bowlingOrder, bowlingPlan: lineup.bowlingPlan};
  return {team, lineup: {...lineup, bowlingOrder: bowlingOrder.map((player) => player.id)}};
}

function recordedMatch(game: ReturnType<typeof play>, ourId: string, second: Team, stage: string): Match {
  return {
    stage, conditions:game.conditions, bowlingPreferenceMargin, opponent: second.label, opponentStrength: second.strength, ours: game.a, theirs: game.b,
    result: game.winner === ourId ? "Won" : game.winner ? "Lost" : "Tied",
    superOvers: game.superOvers.length ? game.superOvers : undefined,
    margin: game.margin, battingFirst: game.firstBats ? "ours" : "theirs",
    stats: [...game.stats.values()], opponentStats: [...game.opponentStats.values()], opponentKeeper: second.keeper,
  };
}

export function simulateDuel(lineup: Lineup, rival: Lineup, seed: string): RatedRun {
  const ours = draftedTeam(lineup, "drafted-xi");
  const name = lineup.name === rival.name ? rival.name + " (away)" : rival.name;
  const theirs = draftedTeam({...rival, name}, "challenger-xi");
  const stage = "Head-to-head";
  const game = play(ours.team, theirs.team, "/friendly/" + seed, stage);
  const match = recordedMatch(game, ours.team.id, theirs.team, stage);
  return {
    name: lineup.name, lineup: ours.lineup, rival: theirs.lineup, stage, leagueWins: 0,
    ...scoreTournament(lineup, [match]), wins: Number(match.result === "Won"), standings: [],
  };
}

export function simulateTournament(lineup: Lineup, seed: string, reuseDaily = false): RatedRun {
  const ourId = "drafted-xi";
  const {team: ours, lineup: submitted} = draftedTeam(lineup, ourId);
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
    if (oursPlays) matches.push(recordedMatch(game, ourId, second, stage));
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
    name: lineup.name, lineup: submitted, stage, leagueWins,
    ...scoreTournament(lineup, matches),
    wins: matches.filter((match) => match.result === "Won").length,
    standings: standings.map((entry) => ({
      team: entry.team.label, played: entry.played, wins: entry.wins, nrr: nrr(entry),
      yours: entry.team === ours,
    })),
  };
}
