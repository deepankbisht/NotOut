import {baselines, playersById, roleNames, type Lineup, type Role} from "./draft";
import {playerScale, teamScale} from "./rules";

export const performanceWeight = .8;
export const impactWeight = .2;

export interface Rating {
  role: Role;
  performance: number;
  impact: number;
  overall: number;
}

export interface SeasonProfile {
  matches: number;
  runs: number;
  balls: number;
  wickets: number;
  delivered: number;
  catches: number;
  stumpings: number;
  batting: number[][];
  bowling: number[][];
  role?: Role;
}

const phaseWeights = [1.15, 1, 1.35];
const ballValues = [0, 1, 2, 3, 4, 5, 6, 0];
type Components = Pick<Rating, "performance" | "impact">;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const runTotal = (counts: number[]) => sum(counts.map((count, i) => count * ballValues[i]));

function compositeRating(role: Role, components: Components): Rating {
  const performance = Math.round(components.performance * playerScale);
  const impact = Math.round(components.impact * playerScale);
  return {role, performance, impact, overall: Math.round(performanceWeight * performance + impactWeight * impact)};
}

function inferredRole(player: SeasonProfile): Role {
  if (player.stumpings > 0) return "WK";
  if (player.delivered / player.matches >= 7) {
    return player.balls / player.matches >= 7 ? "AR" : "BOWL";
  }
  return "BAT";
}

function battingRating(player: SeasonProfile, phaseRuns: number[]): Components {
  if (!player.balls) return {performance: 0, impact: 0};
  const batSurplus = player.batting.map((counts, phase) => runTotal(counts) - sum(counts) * phaseRuns[phase]);
  return {
    performance: clamp(.46 + 1.9 * sum(batSurplus) / (player.balls + 40) + (player.runs / player.matches - 15) / 64),
    impact: clamp(.2 + (player.runs * .56 + sum(batSurplus.map((value, phase) => value * phaseWeights[phase])))
      / (player.matches * 33)),
  };
}

function bowlingRating(player: SeasonProfile, phaseRuns: number[]): Components {
  if (!player.delivered) return {performance: 0, impact: 0};
  const bowlSavings = player.bowling.map((counts, phase) => sum(counts) * phaseRuns[phase] - runTotal(counts));
  const pressureWickets = sum(player.bowling.map((counts, phase) => counts[7] * phaseWeights[phase]));
  return {
    performance: clamp(.38 + 1.8 * sum(bowlSavings) / (player.delivered + 48) + player.wickets / player.matches * .33),
    impact: clamp(.18 + (pressureWickets * 10 + sum(bowlSavings.map((value, phase) => value * phaseWeights[phase])))
      / (player.matches * 25)),
  };
}

function weightedComponents(first: Components, second: Components, weight: number): Components {
  return {
    performance: first.performance * weight + second.performance * (1 - weight),
    impact: first.impact * weight + second.impact * (1 - weight),
  };
}

export function seasonRating(player: SeasonProfile, baseline: number[][]): Rating {
  const phaseRuns = baseline.map((counts) => runTotal(counts) / sum(counts));
  const role = player.role ?? inferredRole(player);
  switch (role) {
    case "BAT":
      return compositeRating(role, battingRating(player, phaseRuns));
    case "BOWL":
      return compositeRating(role, bowlingRating(player, phaseRuns));
    case "AR":
      return compositeRating(role, weightedComponents(battingRating(player, phaseRuns), bowlingRating(player, phaseRuns), .5));
    case "WK": {
      const keeping = clamp((player.catches + player.stumpings * 1.5) / (player.matches * 1.2));
      return compositeRating(role, weightedComponents(battingRating(player, phaseRuns), {performance: keeping, impact: keeping}, .75));
    }
  }
}

export const playerRatings = new Map([...playersById.values()].filter((player) => player.matches > 0).map((player) => [
  player.id, seasonRating(player, baselines[player.year]),
] as const));

export function seasonRatingDetails(rating: Rating) {
  return `${roleNames[rating.role]} · Season performance ${rating.performance} · Season impact ${rating.impact}`;
}

export function lineupRating(lineup: Lineup) {
  let total = 0;
  let weight = 0;
  for (const id of lineup.ids) {
    const rating = playerRatings.get(id);
    if (!rating) continue;
    const influence = id === lineup.captain ? 1.5 : 1;
    total += rating.overall * influence;
    weight += influence;
  }
  return weight ? total / (weight * playerScale) : .5;
}

export function teamMatchRating(contribution: number, netRunRate: number, result: "Won" | "Lost" | "Tied") {
  const scoreboard = clamp(.5 + netRunRate * .09 + (result === "Won" ? .14 : result === "Lost" ? -.14 : 0));
  return roundTeamRating((.75 * contribution + .25 * scoreboard) * teamScale);
}

export function roundTeamRating(value: number) {
  return Math.round(value * 10) / 10;
}
