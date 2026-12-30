export const leagueMatches = 14;
export const qualifyingWins = 8;
export const minimumBowlingOptions = 5;
export const bowlingPreferenceMargin = 2;
export const closeBowlingWeight = .58;
export const standardBowlingWeight = .47;
export const eliteOpponentStrength = 90;
export const leagueVersion = "ipl-14-v1";
export const playerScale = 99;
export const teamScale = 100;

export function qualificationStatus(played: number, wins: number) {
  const remaining = leagueMatches - played;
  const needed = qualifyingWins - wins;
  if (needed <= 0) return "Semifinal qualified";
  if (needed > remaining) return "Out of semifinal contention";
  return `Need ${needed} win${needed === 1 ? "" : "s"} from ${remaining} match${remaining === 1 ? "" : "es"}`;
}
