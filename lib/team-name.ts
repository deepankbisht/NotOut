import type {RunResult} from "./simulation";

export const anonymous = "Anonymous";
export const ownSide = "Your XI";
export const namingLimit = 100;
export const teamNameLength = 32;

export function teamNameIssue(name: string) {
  if (!name.trim() || name.length > teamNameLength) return "Use a team name of 1–32 characters.";
  if (/[\p{Bidi_Control}\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(name)) {
    return "Choose a visible team name without control characters.";
  }
}

export function qualifiesForName(daily?: number, all?: number) {
  return [daily, all].some(rank => rank !== undefined && rank >= 1 && rank <= namingLimit);
}

// The scorecard is immutable. Only its labels change when a name is published.
export function withTeamName<T extends RunResult>(result: T, name: string): T {
  if (name === result.name) return result;
  return {...result, name, lineup: {...result.lineup, name},
    standings: result.standings.map(row => row.yours ? {...row, team: name} : row)};
}
