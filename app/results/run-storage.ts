import type {Mode} from "../../lib/draft";
import type {RunResult} from "../../lib/simulation";

const results = new Map<Mode, RunResult>();

export function rememberRun(result: RunResult, mode: Mode) {
  results.set(mode, result);
}

export function readRun(mode: Mode): RunResult | undefined {
  return results.get(mode);
}
