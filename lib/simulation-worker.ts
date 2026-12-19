import type {Lineup} from "./draft";
import {simulateDuel, simulateTournament} from "./simulation";
import {serializeRun} from "./ranking-data";
import {packRun} from "./run-codec";

export type Job = {lineup: Lineup; rival?: Lineup; seed: string; compact?: boolean};

export function simulate({lineup, rival, seed, compact}: Job) {
  const result = serializeRun(rival ? simulateDuel(lineup, rival, seed) : simulateTournament(lineup, seed, /^\d{4}-\d\d-\d\d$/.test(seed)));
  return {...result, packed: compact ? packRun(result.json) : undefined};
}
