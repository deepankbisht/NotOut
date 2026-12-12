import historical from "../data/ipl-opponents.json";
import {randomFor, shuffle, type Player} from "./draft";
import {eliteOpponentStrength, leagueMatches} from "./rules";

export type FixturePlayer = Pick<Player,
  "id" | "name" | "year" | "matches" | "wickets" | "conceded" | "delivered" | "wides" | "catches" | "batting" | "bowling"
> & {bowls: boolean};

export const historicalBaselines: Record<string, number[][]> = historical.baselines;
const elite = historical.opponents.filter((team) => team.strength >= eliteOpponentStrength);

export function drawOpponents(seed: string) {
  const random = randomFor(`ipl-fixtures/${seed}`);
  // Reserve three playoff-capable teams and draw the other league fixtures from the whole archive.
  const qualifiedOpponents = shuffle(elite, random).slice(0, 3);
  const remaining = historical.opponents.filter((team) => !qualifiedOpponents.includes(team));
  return shuffle([...qualifiedOpponents, ...shuffle(remaining, random).slice(0, leagueMatches - qualifiedOpponents.length)], random);
}
