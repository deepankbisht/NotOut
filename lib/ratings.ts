import {baselines, squads, type Player} from "./draft";
import {playerScale, teamScale} from "./rules";

export interface Rating {
  performance: number;
  impact: number;
  importance: number;
  overall: number;
}

export interface MatchImpact {
  expectedBatRuns: number;
  expectedBowlRuns: number;
  battingValue: number;
  bowlingValue: number;
  fieldingValue: number;
  pressureValue: number;
}

type Contribution = {
  faced: number; runs: number; out: boolean; balls: number;
  conceded: number; wickets: number; dots: number; impact?: MatchImpact;
};

const phaseWeights = [1.15, 1, 1.35];
const ballValues = [0, 1, 2, 3, 4, 5, 6, 0];
const roleWeights = {
  BAT: {bat: .9, bowl: .04, field: .06},
  WK: {bat: .79, bowl: 0, field: .21},
  AR: {bat: .49, bowl: .46, field: .05},
  BOWL: {bat: .1, bowl: .85, field: .05},
};

const zeroImpact: MatchImpact = {
  expectedBatRuns: 0, expectedBowlRuns: 0, battingValue: 0,
  bowlingValue: 0, fieldingValue: 0, pressureValue: 0,
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const runTotal = (counts: number[]) => sum(counts.map((count, i) => count * ballValues[i]));

export function compositeRating(performance: number, impact: number, importance: number): Rating {
  const execution = clamp(performance);
  const influence = clamp(impact);
  const involvement = clamp(importance);
  return {
    performance: Math.round(execution * playerScale),
    impact: Math.round(influence * playerScale),
    importance: Math.round(involvement * playerScale),
    overall: Math.round((execution * .5 + influence * .35 + involvement * .15) * playerScale),
  };
}

const phaseRuns = new Map(Object.entries(baselines).map(([year, phases]) => [
  Number(year), phases.map((counts) => runTotal(counts) / sum(counts)),
]));

export function expectedRuns(year: number, phase: number) {
  return phaseRuns.get(year)![phase];
}

export function emptyImpact(): MatchImpact {
  return {...zeroImpact};
}

function seasonRating(player: Player, teamMatches: number) {
  const batExpectation = player.batting.map((counts, phase) => sum(counts) * expectedRuns(player.year, phase));
  const bowlExpectation = player.bowling.map((counts, phase) => sum(counts) * expectedRuns(player.year, phase));
  const batSurplus = player.batting.map((counts, phase) => runTotal(counts) - batExpectation[phase]);
  const bowlSavings = player.bowling.map((counts, phase) => bowlExpectation[phase] - runTotal(counts));
  const role = roleWeights[player.role];
  const keeping = (player.catches + player.stumpings * 1.5) / player.matches;
  const battingExecution = clamp(.46 + 1.9 * sum(batSurplus) / (player.balls + 40)
    + (player.runs / player.matches - 15) / 64);
  const bowlingExecution = clamp(.38 + 1.8 * sum(bowlSavings) / (player.delivered + 48)
    + player.wickets / player.matches * .33);
  const execution = role.bat * battingExecution + role.bowl * bowlingExecution + role.field * clamp(keeping / 1.2);
  const battingImpact = clamp(.2 + (player.runs * .56 + sum(batSurplus.map((value, phase) => value * phaseWeights[phase])))
    / (player.matches * 33));
  const pressureWickets = sum(player.bowling.map((counts, phase) => counts[7] * phaseWeights[phase]));
  const bowlingImpact = clamp(.18 + (pressureWickets * 10 + sum(bowlSavings.map((value, phase) => value * phaseWeights[phase])))
    / (player.matches * 25));
  const impact = role.bat * battingImpact + role.bowl * bowlingImpact + role.field * clamp(keeping / 1.2);
  const battingUsage = clamp(player.balls / (player.matches * 25));
  const bowlingUsage = clamp(player.delivered / (player.matches * 22));
  const usage = role.bat * battingUsage + role.bowl * bowlingUsage + role.field * clamp(keeping);
  return compositeRating(execution, impact, .55 * player.matches / teamMatches + .45 * usage);
}

export const playerRatings = new Map(squads.flatMap(({players}) => {
  const mostAppearances = Math.max(...players.map((player) => player.matches));
  return players.map((player) => [player.id, seasonRating(player, mostAppearances)] as const);
}));

export function pressureForBall(phase: number, needed: number, ballsLeft: number, wicketsLeft: number) {
  if (!Number.isFinite(needed)) return phaseWeights[phase];
  const rate = needed / Math.max(1, ballsLeft);
  const closeChase = Math.max(0, 1 - Math.abs(rate - 1.35) / 1.35);
  return phaseWeights[phase] + closeChase * (1 - ballsLeft / 120) * .65
    + Number(wicketsLeft <= 3) * .18;
}

export function matchRating(stat: Contribution) {
  const context = stat.impact ?? zeroImpact;
  const batWeight = Math.min(1, stat.faced / 20);
  const bowlWeight = Math.min(1, stat.balls / 20);
  const fieldWeight = Math.min(.75, context.fieldingValue / 12);
  const weight = batWeight + bowlWeight + fieldWeight;
  if (!weight) return null;

  const batForm = clamp(.49 + (stat.runs - context.expectedBatRuns - Number(stat.out) * 3) / (stat.faced + 12) * 1.55);
  const bowlForm = clamp(.44 + (context.expectedBowlRuns - stat.conceded + 5 * stat.wickets) / (stat.balls + 12) * 1.3
    + stat.dots / Math.max(1, stat.balls) * .19);
  const fieldForm = clamp(.55 + context.fieldingValue / 23);
  const execution = (batWeight * batForm + bowlWeight * bowlForm + fieldWeight * fieldForm) / weight;
  const impact = .28 + (stat.runs * .34 + stat.wickets * 3 + context.battingValue + context.bowlingValue + context.fieldingValue) / 54;
  const importance = .19 + .39 * Math.min(1, (stat.faced + stat.balls) / 32)
    + .42 * clamp((context.pressureValue + context.fieldingValue) / 29);
  return compositeRating(execution, impact, importance);
}

export function teamMatchRating(
  players: {id: string; rating: Rating | null}[], captain: string, netRunRate: number, result: "Won" | "Lost" | "Tied",
) {
  let total = 0;
  let weight = 0;
  for (const player of players) {
    if (!player.rating) continue;
    const influence = (.72 + player.rating.importance / playerScale * .28) * (player.id === captain ? 1.5 : 1);
    total += player.rating.overall * influence;
    weight += influence;
  }
  const contribution = weight ? total / (weight * playerScale) : .5;
  const scoreboard = clamp(.5 + netRunRate * .09 + (result === "Won" ? .14 : result === "Lost" ? -.14 : 0));
  return roundTeamRating((.75 * contribution + .25 * scoreboard) * teamScale);
}

export function roundTeamRating(value: number) {
  return Math.round(value * 10) / 10;
}
