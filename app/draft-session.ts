import type {Lineup} from "../lib/draft";
import type {RoomView} from "../lib/multiplayer";

export type DraftState = {lineup: Lineup; draw: number; rerollsLeft: number; revealed: boolean; blind?: boolean; friend?: RoomView};

// Keep drafts available during in-app navigation for the lifetime of the page.
const drafts = new Map<string, {day: string; draft: DraftState}>();

export function readDraft(mode: string, day: string) {
  const saved = drafts.get(mode);
  return saved && (mode !== "daily" || saved.day === day) ? saved.draft : undefined;
}

export function rememberDraft(mode: string, day: string, draft: DraftState) {
  drafts.set(mode, {day, draft});
}

export function clearDraft(mode: string) {
  drafts.delete(mode);
}
