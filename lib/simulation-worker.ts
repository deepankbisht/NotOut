import type {Lineup} from "./draft";
import {simulateTournament} from "./simulation";
import {serializeRun} from "./ranking-data";

export type Job = {lineup: Lineup; seed: string};

export function simulate({lineup, seed}: Job) {
  return serializeRun(simulateTournament(lineup, seed, /^\d{4}-\d\d-\d\d$/.test(seed)));
}
