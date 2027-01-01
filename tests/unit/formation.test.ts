import {test} from "node:test";
import assert from "node:assert/strict";
import {battingPositions, canBowl, canCompleteDraft, completeDraft, draftAvailability, freeSlotMatches, isFormation,
  fillRolledDraft, nextPlayableRoll, playersById, roleCounts, rollDeck, seasonXI, squadsById, validateLineup, type Formation, type Player} from "../../lib/draft";
import {practiceLineup} from "../lineups";

const empty = () => battingPositions.map<Player | undefined>(() => undefined);
const mix = {BAT: 4, WK: 1, AR: 3, BOWL: 3};

test("role targets require eleven places and at least one keeper, without a specialist bowler quota", () => {
  for (const invalid of [null, [], {...mix, BAT: 3}, {...mix, BAT: 5, WK: 0}, {...mix, BAT: -1, AR: 8},
    {...mix, BOWL: 2.5, BAT: 4.5}, {...mix, WK: "1"}, {...mix, other: 0}, {BAT: 4, WK: 7, BOWL: 0, AR: 0}]) {
    assert.equal(isFormation(invalid), false);
  }
  for (const target of [mix, {BAT: 3, WK: 2, AR: 6, BOWL: 0}, {BAT: 5, WK: 1, AR: 1, BOWL: 4},
    {BAT: 3, WK: 1, AR: 0, BOWL: 7}, {BAT: 6, WK: 1, AR: 2, BOWL: 2}]) {
    assert.equal(isFormation(target), true);
    const xi = completeDraft(empty(), p => p.rating?.overall, target)!;
    assert.deepEqual(roleCounts(xi), target);
    assert.ok(xi.filter(canBowl).length >= 5);
    assert.equal(validateLineup({ids: xi.map(p => p.id), formation: target, captain: xi[0].id,
      keeper: xi.find(p => p.role === "WK")!.id, name: "Formation"}, "practice", ""), null);
  }
});

test("slot filters, quick fill and final validation all enforce the requested roles", () => {
  const lineup = practiceLineup();
  const xi = lineup.ids.map(id => playersById.get(id)!);
  const target = roleCounts(xi);
  const other = {...target, BAT: target.BAT + 1, BOWL: target.BOWL - 1};
  assert.match(validateLineup({...lineup, formation: other}, "practice", "")!, /formation/i);
  assert.equal(validateLineup({...lineup, formation: target}, "practice", ""), null);
  assert.equal(canCompleteDraft(xi, undefined, other), false);
  const slots = xi.map(p => p.role === "WK" ? undefined : p);
  const {issues} = draftAvailability(slots, xi, undefined, target);
  assert.equal(issues.get(lineup.keeper), null);
  assert.deepEqual(roleCounts(completeDraft(slots, undefined, target)!), target);
  const onlyOne = {...mix, BAT: 1, AR: 6};
  const first = empty();
  const batters = [...playersById.values()].filter(p => p.role === "BAT" && p.battingPositions.includes(1));
  first[0] = batters[0];
  const extra = batters.find(p => p.person !== first[0]!.person)!;
  assert.match(draftAvailability(first, [extra], undefined, onlyOne).issues.get(extra.id)!, /formation/);
});

test("rolls skip squads that would strand a later slot and keep the original draw numbers", () => {
  const xi = practiceLineup().ids.map(id => playersById.get(id)!);
  const slots = xi.map((p, i) => i === 0 || i === 3 ? undefined : p);
  const [opener, , , batter] = xi;
  const squad = (player: Player) => ({...squadsById.get(player.squad)!, players: [player]});
  // This version of the only available opener can play only at No. 4.
  const deck = [squad({...opener, id: "other-season", battingPositions: [4]}), squad(batter), squad(opener)];
  const first = nextPlayableRoll(slots, deck, 0, roleCounts(xi));
  assert.ok(first);
  assert.equal(first.draw, 1);
  assert.deepEqual(first.available.placements.get(batter.id), [4]);
  assert.equal(first.available.canReroll, false);
  assert.equal(nextPlayableRoll(slots, deck, 2, roleCounts(xi)), undefined);
  slots[3] = batter;
  const last = nextPlayableRoll(slots, deck, first.draw + 1, roleCounts(xi));
  assert.equal(last?.draw, 2);
  assert.deepEqual(last?.available.placements.get(opener.id), [1]);
  assert.equal(nextPlayableRoll(slots, deck, deck.length), undefined);
});

test("rolled drafts can complete all eleven slots without exceeding the reroll budget", () => {
  for (const mode of ["solo", "daily", "practice"] as const) {
    const seed = "2026-10-15";
    const deck = rollDeck(mode, seed, seed);
    const slots = empty();
    const target: Formation = {BAT: 4, WK: 2, AR: 2, BOWL: 3};
    assert.ok(canCompleteDraft(slots, deck, target));
    for (let start = 0; slots.includes(undefined);) {
      const roll = nextPlayableRoll(slots, deck, start, target);
      assert.ok(roll);
      const {placements, canReroll} = roll.available;
      const player = roll.squad.players.find(p => placements.get(p.id)?.length);
      assert.ok(player);
      start = roll.draw + 1;
      if (canReroll && roll.draw < 2) continue;
      slots[placements.get(player.id)![0] - 1] = player;
    }
    assert.ok(slots.every(p => p !== undefined));
    assert.deepEqual(roleCounts(slots), target);
    assert.ok(slots.filter(canBowl).length >= 5);
    assert.equal(canCompleteDraft(empty(), deck.slice(0, 10), target), false);
  }
  const season = seasonXI(2016, mix)!;
  assert.deepEqual(roleCounts(season.ids.map(id => playersById.get(id)!)), mix);
});

test("Quick fill respects the revealed roll, earlier picks, rerolls and formation", () => {
  for (const seed of ["1", "338", "practice", "strikers"]) {
    const deck = rollDeck("practice", "", seed);
    const slots = empty();
    const first = nextPlayableRoll(slots, deck, 0, mix)!;
    const [id, [position]] = first.available.placements.entries().next().value!;
    slots[position - 1] = playersById.get(id);
    // Re-roll once for the second pick. Quick fill must keep that newly displayed roster.
    const revealed = nextPlayableRoll(slots, deck, first.draw + 2, mix)!;
    const fill = fillRolledDraft(slots, deck, revealed.draw, mix)!;
    assert.equal(fill.picks.length, 10);
    assert.equal(fill.picks[0].draw, revealed.draw);
    assert.equal(fill.players[position - 1]?.id, id);
    assert.deepEqual(roleCounts(fill.players), mix);
    const draft = {seed, picks: [{id, draw: first.draw}, ...fill.picks]};
    const ids = fill.players.map(p => p.id);
    assert.equal(validateLineup({ids, draft, formation: mix, captain:id, name:"Team",
      keeper:fill.players.find(p=>p.role === "WK")!.id}, "practice",""), null);
    assert.equal(fillRolledDraft(slots, deck, deck.length - 1, mix), null);
  }
});

test("role reservations protect scarce positions and slot search agrees with manual placement", () => {
  const tight = {WK: 1, BAT: 2, AR: 0, BOWL: 8};
  assert.equal(seasonXI(2008, tight), null);
  const cards = [...playersById.values()].filter(p => p.battingPositions.includes(2)).slice(0, 36);
  const slots = empty();
  const target = {BAT: 0, WK: 1, AR: 5, BOWL: 5};
  const {placements} = draftAvailability(slots, cards, undefined, target);
  const valid = cards.filter(p => placements.get(p.id)?.includes(2));
  assert.deepEqual(freeSlotMatches(slots, cards, 2, target), valid.slice(0, 31));
  const suggestions = freeSlotMatches(slots, cards, 2, target, true);
  assert.equal(new Set(suggestions.map(p => p.person)).size, suggestions.length);
  assert.ok(suggestions.length > 0 && suggestions.every(p => p.role !== "BAT"));
});
