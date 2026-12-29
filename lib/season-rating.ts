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

type Phase = {runsPerBall: number; wicketsPerBall: number};
const weighted = (values: number[]) => sum(values.map((value, i) => value * phaseWeights[i]));
const limit = (value: number, bound: number) => Math.max(-bound, Math.min(bound, value));

// Leave room at the top so a strong season and an exceptional one can still differ.
function scale(points: number) {
  const score = points <= 86 ? points : 86 + (points - 86) * .6;
  return Math.max(0, Math.min(playerScale, score));
}

// Compare output to 600 runs or 24 wickets over 15 matches. Totals and output
// per match carry independent weight. Neither a long schedule nor a short burst
// can supply all the performance points on its own.
function production(total: number, benchmark: number, matches: number, efficiency: number, pressure: number): Components {
  const volume = total / benchmark;
  const pace = volume * 15 / matches;
  return {
    performance: scale(48 + Math.min(32, 26 * volume) + Math.min(24, 20 * pace) + efficiency),
    impact: scale(34 + Math.min(60, 50 * pace) + limit(pressure / (matches + 2), 30)),
  };
}

function battingRating(player: SeasonProfile, phases: Phase[]): Components {
  // Compare like-for-like legal deliveries. Bin 7 contains bowler-credited
  // dismissals, so survival is measured against that same risk in each phase.
  const surplus = player.batting.map((counts, i) => runTotal(counts) - sum(counts) * phases[i].runsPerBall);
  const wicketsSaved = player.batting.map((counts, i) => sum(counts) * phases[i].wicketsPerBall - counts[7]);
  const sample = player.balls + 60;
  const efficiency = limit(43 * sum(surplus) / sample, 14) + limit(200 * sum(wicketsSaved) / sample, 6);
  const pressure = 1.7 * (weighted(surplus) + 6 * weighted(wicketsSaved));
  return production(player.runs, 600, player.matches, efficiency, pressure);
}

function bowlingRating(player: SeasonProfile, phases: Phase[]): Components {
  const savings = player.bowling.map((counts, i) => sum(counts) * phases[i].runsPerBall - runTotal(counts));
  // Every wicket already counts towards output. Only add the phase premium here.
  const pressureWickets = sum(player.bowling.map((counts, i) => counts[7] * (phaseWeights[i] - 1)));
  const efficiency = limit(58 * sum(savings) / (player.delivered + 60), 17);
  return production(player.wickets, 24, player.matches, efficiency, 1.7 * weighted(savings) + 27 * pressureWickets);
}

// A productive second skill can close up to half the gap to 99. A player
// who wasn't asked to bowl or bat keeps their specialist score.
function allRounderScore(bat: number, bowl: number) {
  const primary = Math.max(bat, bowl);
  const secondary = clamp((Math.min(bat, bowl) - 48) / 40);
  return primary + (playerScale - primary) * .5 * secondary;
}

function roleComponents(player: SeasonProfile, phases: Phase[]): Components {
  switch (player.role) {
    case "BAT":
      return battingRating(player, phases);
    case "BOWL":
      return bowlingRating(player, phases);
    case "AR": {
      if (!player.delivered) return battingRating(player, phases);
      if (!player.balls) return bowlingRating(player, phases);
      const bat = battingRating(player, phases);
      const bowl = bowlingRating(player, phases);
      return {
        performance: allRounderScore(bat.performance, bowl.performance),
        impact: allRounderScore(bat.impact, bowl.impact),
      };
    }
    case "WK": {
      const batting = battingRating(player, phases);
      const keeping = clamp((player.catches + player.stumpings * 1.5) / (player.matches * 1.3));
      const withGloves = (score: number) => score + (playerScale - score) * .25 * keeping;
      return {performance: withGloves(batting.performance), impact: withGloves(batting.impact)};
    }
  }
}

export function earnedSeasonRating({performance, impact}: Components) {
  return Math.round(performanceWeight * performance + impactWeight * impact);
}

export function seasonRating(player: SeasonProfile, baseline: number[][]): Rating {
  if (!player.matches) return {role: player.role, performance: 0, impact: 0, overall: 0};
  const phases = baseline.map(counts => {
    const balls = sum(counts) || 1;
    return {runsPerBall: runTotal(counts) / balls, wicketsPerBall: counts[7] / balls};
  });
  const components = roleComponents(player, phases);
  const performance = Math.round(components.performance);
  const impact = Math.round(components.impact);
  const score = earnedSeasonRating({performance, impact});
  const next = ratingThresholds.find(({matches}) => player.matches < matches);
  const overall = next ? Math.min(score, next.rating - 1) : score;
  return {role: player.role, performance, impact, overall};
}
