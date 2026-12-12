import {readFileSync} from "node:fs";
import {join} from "node:path";
import {playersById} from "./draft";
import {historicalBaselines} from "./opponents";
import {playerRatings, seasonRating, type SeasonProfile} from "./ratings";

type ProfilesBySeason = Record<number, Record<string, SeasonProfile>>;
let profiles: ProfilesBySeason | undefined;
const draftRatingsBySeason = new Map([...playersById.values()].map((player) => [
  `${player.year}:${player.person}`, playerRatings.get(player.id)!,
] as const));

export function archiveRating(year: number, person: string) {
  const draftRating = draftRatingsBySeason.get(`${year}:${person}`);
  if (draftRating) return draftRating;
  profiles ??= JSON.parse(readFileSync(join(process.cwd(), "data", "ipl-rating-profiles.json"), "utf8")) as ProfilesBySeason;
  const profile = profiles[year]?.[person];
  return profile ? seasonRating(profile, historicalBaselines[year]) : undefined;
}
