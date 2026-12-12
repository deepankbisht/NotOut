import type {Mode} from "../../lib/draft";
import type {RunResult} from "../../lib/simulation";

let recent: {mode: Mode; result: RunResult} | undefined;

export function rememberRun(result: RunResult, mode: Mode) {
  recent = {mode, result};
  try {
    sessionStorage.setItem(`cricket-result:${mode}`, JSON.stringify(result));
  } catch {
    // The current result stays available during navigation.
  }
}

export function readRun(mode: Mode): RunResult | undefined {
  if (recent?.mode === mode) return recent.result;
  try {
    const raw = sessionStorage.getItem(`cricket-result:${mode}`);
    return raw ? JSON.parse(raw) as RunResult : undefined;
  } catch {
    return undefined;
  }
}
