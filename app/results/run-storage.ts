import type {Mode} from "../../lib/draft";
import type {RunResult} from "../../lib/simulation";

export const playbackTempo = {Slow: 220, Normal: 110, Fast: 35, "Ultra fast": 17};
export type PlaybackSpeed = keyof typeof playbackTempo;
export type Delivery = {step: number; paused: boolean};
type Playback = {revealed: number; automatic: boolean; speed: PlaybackSpeed; live?: Delivery};
export type SavedRun = {result: RunResult; playback?: Playback};

// One snapshot per mode in this tab. Refresh still starts a new draft.
const results = new Map<Mode, SavedRun>();

export function rememberRun(result: RunResult, mode: Mode) {
  results.set(mode, {result});
}

export function rememberPlayback(mode: Mode, result: RunResult, playback: Playback) {
  // A late callback from an old match must never replace a newly simulated XI.
  if (results.get(mode)?.result === result) results.set(mode, {result, playback});
}

export function replaceRun(mode: Mode, current: RunResult, next: RunResult) {
  const saved = results.get(mode);
  if (saved?.result === current) results.set(mode, {...saved, result: next});
}

export function clearRun(mode: Mode) {
  results.delete(mode);
}

export function readRun(mode: Mode) {
  return results.get(mode);
}
