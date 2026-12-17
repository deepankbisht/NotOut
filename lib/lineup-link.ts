import type {Lineup} from "./draft";

// Only send player-season IDs and positions. The recipient always plays an unranked match.
export function freeDraftLink({ids, captain, keeper, bowlingOrder}: Pick<Lineup, "ids" | "captain" | "keeper" | "bowlingOrder">) {
  const position = (id: string) => ids.indexOf(id) + 1;
  const code = [ids.join(","), position(captain), position(keeper), bowlingOrder?.map(position).join(",")].join("~");
  return "/free?xi=" + encodeURIComponent(code);
}
