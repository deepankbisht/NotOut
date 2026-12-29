import type {Lineup, Mode} from "../lib/draft";

export type DraftState = {lineup: Lineup; draw: number; rerollsLeft: number; revealed: boolean; squadId?: string; blind?: boolean};

// Keep drafts available during in-app navigation for the lifetime of the page.
const drafts = new Map<Mode, {day: string; draft: DraftState}>();

export function readDraft(mode: Mode, day: string) {
  const saved = drafts.get(mode);
  return saved && (mode !== "daily" || saved.day === day) ? saved.draft : undefined;
}

export function rememberDraft(mode: Mode, day: string, draft: DraftState) {
  drafts.set(mode, {day, draft});
}

export function clearDraft(mode: Mode) {
  drafts.delete(mode);
}
