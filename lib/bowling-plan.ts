// Zero-based indices into each captain's bowling order, one per over.
export const bowlingPlans = {
  balanced: {
    label: "Balanced", detail: "Your opening pair bowl the first four and last four overs.",
    rotation: [0, 1, 0, 1, 2, 3, 4, 2, 3, 4, 2, 3, 4, 2, 3, 4, 0, 1, 0, 1],
  },
  powerplay: {
    label: "Powerplay", detail: "Your openers bowl all six powerplay overs and return for 19 and 20.",
    rotation: [0, 1, 0, 1, 0, 1, 2, 3, 4, 2, 3, 4, 2, 3, 4, 2, 3, 4, 0, 1],
  },
  death: {
    label: "Death overs", detail: "Save three overs each from your opening pair for overs 15 to 20.",
    rotation: [0, 1, 2, 3, 4, 2, 3, 4, 2, 3, 4, 2, 3, 4, 0, 1, 0, 1, 0, 1],
  },
} as const;

export type BowlingPlan = keyof typeof bowlingPlans;

export function isBowlingPlan(value: unknown): value is BowlingPlan {
  return typeof value === "string" && Object.hasOwn(bowlingPlans, value);
}

export function scheduledOvers(plan: BowlingPlan | undefined, slot: number) {
  return bowlingPlans[plan ?? "balanced"].rotation.flatMap((index, over) => index === slot ? [over + 1] : []);
}
