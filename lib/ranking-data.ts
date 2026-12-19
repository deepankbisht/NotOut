import {playersById} from "./draft";
import {playerRatings} from "./ratings";
import type {RatedRun, RunResult} from "./simulation";

export function leagueRate(run: RunResult) {
  return Number((run.standings?.find((row) => row.yours)?.nrr ?? 0).toFixed(3));
}

export function publicXI(run: RunResult) {
  return (run.matches[0]?.stats ?? []).map(({id, name}) => {
    const player = playersById.get(id);
    return {
      id, name, club: player?.club, year: player?.year, role: player?.role, rating: playerRatings.get(id)?.overall,
      bowlingPlan: id === run.lineup.captain ? run.lineup.bowlingPlan : undefined,
      bowlingSlot: (run.lineup.bowlingOrder?.indexOf(id) ?? -1) + 1,
      captain: id === run.lineup.captain, keeper: id === run.lineup.keeper,
    };
  });
}

export function serializeRun(result: RatedRun) {
  const {name, stage, wins, leagueWins, teamRating} = result;
  return {name, stage, wins, leagueWins, teamRating, nrr: leagueRate(result),
    xi: JSON.stringify(publicXI(result)), json: JSON.stringify(result)};
}

export type StoredRun = ReturnType<typeof serializeRun> & {packed?: string};
