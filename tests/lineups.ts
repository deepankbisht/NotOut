import {battingPositions, canBowl, defaultBowlingOrder, fillRolledDraft, nextPlayableRoll, randomFor, rollDeck, validateLineup, type Lineup, type Player, type RollPick} from "../lib/draft";

// Deterministic scenarios for the practice XI, shared across scorecard and replay tests.
export const practiceScenarios = {
  champion: "match-model-0",
  leagueTie: {seed: "match-model-14", index: 1},
  repeatSuperOver: "match-model-1961",
} as const;

export function practiceLineup(name = "Scorecard Test XI"): Lineup {
  return {
    name,
    ids: [
      "csk-2018-70d205c9", "rr-2018-5574750c", "srh-2018-d027ba9f", "kxip-2019-00ea847a",
      "kkr-2018-c03f1114", "csk-2018-4a8a2e3b", "kxip-2019-495d42a5", "srh-2018-5f547c8b",
      "csk-2019-23eeb873", "mi-2019-462411b3", "csk-2019-acee4cc4",
    ],
    captain: "csk-2018-70d205c9",
    keeper: "kkr-2018-c03f1114",
    bowlingOrder: [
      "csk-2019-23eeb873", "mi-2019-462411b3", "csk-2019-acee4cc4",
      "srh-2018-5f547c8b", "rr-2018-5574750c", "kxip-2019-495d42a5",
    ],
  };
}

export function rolledLineup(seed: string, name = "Practice XI", mode: "practice" | "solo" = "practice"): Lineup {
  const deck = rollDeck(mode, "", seed);
  const filled = fillRolledDraft(battingPositions.map(() => undefined), deck, 0);
  if (!filled) throw new Error("Expected a playable deck");
  const {players, picks} = filled;
  const ids = players.map(p => p.id);
  return {ids, name, captain: ids[0], keeper: players.find(p => p.role === "WK")!.id,
    bowlingOrder: defaultBowlingOrder(players.filter(canBowl)).map(p => p.id), draft: {seed, picks}};
}

export function dailyLineup(day: string, name: string, variant = 0): Lineup {
  const random = randomFor(day + "/" + variant);
  const slots = battingPositions.map<Player | undefined>(() => undefined);
  const deck = rollDeck("daily", day, day);
  const picks: RollPick[] = [];
  for (let start = 0; picks.length < slots.length;) {
    const roll = nextPlayableRoll(slots, deck, start);
    if (!roll) throw new Error(`No eligible squad for pick ${picks.length + 1} on ${day}`);
    const {draw, squad, available: {placements}} = roll;
    const options = squad.players.filter(({id}) => placements.get(id)?.length);
    const player = options[variant ? Math.floor(random() * options.length) : 0];
    slots[placements.get(player.id)![0] - 1] = player;
    picks.push({draw, id: player.id});
    start = draw + 1;
  }
  const ids = slots.map((player) => player?.id ?? "");
  const lineup = {name, ids, captain: ids[0], keeper: slots.find((player) => player?.role === "WK")?.id ?? "",
    draft: {seed: day, picks}};
  const issue = validateLineup(lineup, "daily", day);
  if (issue) throw new Error(`Daily test draft for ${day} failed. ${issue}`);
  return lineup;
}
