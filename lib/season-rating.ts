import type {Role} from "./draft";
import {playerScale} from "./rules";

export const performanceWeight = .8;
export const impactWeight = .2;
export const eliteRating = 95;
export const eliteRatingMatches = 12;

// The first unmet appearance requirement sets the ceiling for the earned score.
export const ratingThresholds = [
  {rating: 80, matches: 3},
  {rating: 85, matches: 5},
  {rating: 90, matches: 7},
  {rating: eliteRating, matches: eliteRatingMatches},
] as const;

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
  role: Role;
}

const phaseWeights = [1.15, 1, 1.35];
const ballValues = [0, 1, 2, 3, 4, 5, 6, 0];
type Components = Pick<Rating, "performance" | "impact">;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const runTotal = (counts: number[]) => sum(counts.map((count, i) => count * ballValues[i]));

function battingRating(player: SeasonProfile, phaseRuns: number[]): Components {
  if (!player.balls) return {performance: 0, impact: 0};
  const batSurplus = player.batting.map((counts, phase) => runTotal(counts) - sum(counts) * phaseRuns[phase]);
  return {
    performance: clamp(.45 + 1.5 * sum(batSurplus) / (player.balls + 60) + (player.runs / player.matches - 15) / 73),
    impact: clamp(.16 + (player.runs * .56 + sum(batSurplus.map((value, phase) => value * phaseWeights[phase])))
      / (player.matches * 41)),
  };
}

function bowlingRating(player: SeasonProfile, phaseRuns: number[]): Components {
  if (!player.delivered) return {performance: 0, impact: 0};
  const bowlSavings = player.bowling.map((counts, phase) => sum(counts) * phaseRuns[phase] - runTotal(counts));
  const pressureWickets = sum(player.bowling.map((counts, phase) => counts[7] * phaseWeights[phase]));
  return {
    performance: clamp(.35 + 1.59 * sum(bowlSavings) / (player.delivered + 64) + player.wickets / player.matches * .285),
    impact: clamp(.15 + (pressureWickets * 10 + sum(bowlSavings.map((value, phase) => value * phaseWeights[phase])))
      / (player.matches * 31)),
  };
}

function weightedComponents(first: Components, second: Components, weight: number): Components {
  return {
    performance: first.performance * weight + second.performance * (1 - weight),
    impact: first.impact * weight + second.impact * (1 - weight),
  };
}

function roleComponents(player: SeasonProfile, phaseRuns: number[]): Components {
  switch (player.role) {
    case "BAT":
      return battingRating(player, phaseRuns);
    case "BOWL":
      return bowlingRating(player, phaseRuns);
    case "AR":
      return weightedComponents(battingRating(player, phaseRuns), bowlingRating(player, phaseRuns), .5);
    case "WK": {
      const keeping = clamp((player.catches + player.stumpings * 1.5) / (player.matches * 1.3));
      return weightedComponents(battingRating(player, phaseRuns), {performance: keeping, impact: keeping}, .75);
    }
  }
}

export function earnedSeasonRating({performance, impact}: Components) {
  return Math.round(performanceWeight * performance + impactWeight * impact);
}

export function seasonRating(player: SeasonProfile, baseline: number[][]): Rating {
  const phaseRuns = baseline.map((counts) => runTotal(counts) / sum(counts));
  const components = roleComponents(player, phaseRuns);
  const performance = Math.round(components.performance * playerScale);
  const impact = Math.round(components.impact * playerScale);
  const score = earnedSeasonRating({performance, impact});
  const next = ratingThresholds.find(({matches}) => player.matches < matches);
  const overall = next ? Math.min(score, next.rating - 1) : score;
  return {role: player.role, performance, impact, overall};
}
