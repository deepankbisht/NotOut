import type {Lineup} from "./draft";

type SharedXI = Pick<Lineup, "ids" | "captain" | "keeper" | "bowlingOrder" | "bowlingPlan">;

// Keep names, draft seeds, rolls and browser identity out of both kinds of link.
export function lineupCode({ids, captain, keeper, bowlingOrder, bowlingPlan}: SharedXI) {
  const position = (id: string) => ids.indexOf(id) + 1;
  const code = [ids.join(","), position(captain), position(keeper), bowlingOrder?.map(position).join(",")].join("~");
  return bowlingPlan ? code + "~" + bowlingPlan : code;
}

export function freeDraftLink(lineup: SharedXI) {
  return "/free?xi=" + encodeURIComponent(lineupCode(lineup));
}

export function challengeLink(lineup: SharedXI) {
  return "/free?challenge=" + encodeURIComponent(lineupCode(lineup));
}
