import {randomUUID} from "node:crypto";
import {dayInIndia} from "./draft";
import {leagueVersion} from "./rules";

export function parseReport(input: object) {
  if (Object.keys(input).some(key => !["kind", "board", "team", "day"].includes(key))) return;
  const {kind, board, team, day} = input as Record<string, unknown>;
  if ((kind !== "name" && kind !== "remove") ||
    (board !== "daily" && board !== "all" && board !== "previous") ||
    typeof team !== "string" || team.length > 32 || /[\p{Bidi_Control}\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(team) ||
    !/[\p{L}\p{N}\p{S}\p{P}]/u.test(team) ||
    typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < "2008-01-01" || day > dayInIndia() ||
    !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return;
  return {id: randomUUID(), created: Date.now(), kind, board, team: team.trim(), day,
    version: board === "previous" ? "previous" : leagueVersion};
}

export type Report = NonNullable<ReturnType<typeof parseReport>>;
