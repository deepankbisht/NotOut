import {playersById, roleNames, type Lineup} from "./draft";
import {playerScale, teamScale} from "./rules";
import {earnedSeasonRating, type Rating} from "./season-rating";
import type {Innings} from "./simulation";

export {eliteRating, eliteRatingMatches, performanceWeight, impactWeight, seasonRating, type Rating} from "./season-rating";

const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const playerRatings = new Map([...playersById.values()].flatMap((player) =>
  player.rating ? [[player.id, player.rating] as const] : []));

export function seasonRatingDetails(rating: Rating) {
  const details = `${roleNames[rating.role]} · Season performance ${rating.performance} · Season impact ${rating.impact}`;
  return rating.overall < earnedSeasonRating(rating)
    ? `${details} · Overall capped at ${rating.overall} by the number of matches played`
    : details;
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

export const ballsForRate = (innings: Innings) => innings.wickets === 10 ? 120 : innings.balls;

export function matchNetRate(ours: Innings, theirs: Innings) {
  return 6 * (ours.runs / Math.max(1, ballsForRate(ours)) - theirs.runs / Math.max(1, ballsForRate(theirs)));
}

export function teamMatchRating(contribution: number, netRunRate: number, result: "Won" | "Lost" | "Tied") {
  const scoreboard = clamp(.5 + netRunRate * .09 + (result === "Won" ? .14 : result === "Lost" ? -.14 : 0));
  return roundTeamRating((.75 * contribution + .25 * scoreboard) * teamScale);
}

export function roundTeamRating(value: number) {
  return Math.round(value * 10) / 10;
}
