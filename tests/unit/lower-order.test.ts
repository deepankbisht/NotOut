import assert from "node:assert/strict";
import {test} from "node:test";
import {
  battingPositions, canBowl, canCompleteDraft, completeDraft, draftAvailability, freeSlotMatches,
  isFormation, playersById, playsAt, readSharedXI, squadsById, validateLineup, type Player,
} from "../../lib/draft";
import {lineupCode} from "../../lib/lineup-link";
import {practiceLineup} from "../lineups";

const jayant = playersById.get("mi-2020-81049310")!;
const hardik = playersById.get("mi-2020-dbe50b21")!;

test("season openers can take either opening slot without gaining a middle-order position", () => {
  const watson = playersById.get("csk-2018-4329fbb5")!;
  const gill = playersById.get("gt-2024-b4b99816")!;
  const empty = battingPositions.map<Player | undefined>(() => undefined);
  const choices = draftAvailability(empty, [watson, gill]);
  for (const opener of [watson, gill]) {
    assert.deepEqual(choices.placements.get(opener.id)?.filter(pos => pos <= 7), [1, 2]);
    for (const slot of [1, 2]) {
      assert.deepEqual(freeSlotMatches(empty, [opener], slot), [opener]);
      assert.equal(playsAt({...opener, matches: 0}, slot), false);
    }
  }
  empty[1] = watson;
  assert.deepEqual(draftAvailability(empty, [gill]).placements.get(gill.id), [1]);
  assert.deepEqual(watson.battingPositions, [1]);
  assert.deepEqual(gill.battingPositions, [2]);
});

test("only openers share slots, 3–7 require recorded positions and 8–11 use bowling roles", () => {
  for (const p of playersById.values()) {
    for (const slot of battingPositions) {
      const eligible = slot <= 2 ? p.battingPositions.some(pos => pos === 1 || pos === 2)
        : slot <= 7 ? p.battingPositions.includes(slot) : p.role === "AR" || p.role === "BOWL";
      assert.equal(playsAt(p, slot), Boolean(p.matches && eligible), p.id + " at " + slot);
    }
  }
  assert.deepEqual(jayant.battingPositions, []);
  assert.equal(playsAt(jayant, 7), false);
  assert.equal(playsAt(hardik, 7), true);
  for (const value of [0, 7.5, 8.5, 12, NaN]) assert.equal(playsAt(jayant, value), false);
  assert.equal(isFormation({BAT: 6, WK: 2, AR: 1, BOWL: 2}), false);
});

test("a bowler who never batted can finish the XI in Free Draft, rolled squads and shared links", () => {
  const lineup = practiceLineup();
  delete lineup.bowlingOrder;
  const squad = squadsById.get(jayant.squad)!;
  const empty = battingPositions.map<Player | undefined>(() => undefined);
  assert.deepEqual(draftAvailability(empty, squad.players).placements.get(jayant.id), [8, 9, 10, 11]);
  for (let slot = 8; slot <= 11; slot++) {
    const xi = {...lineup, ids: [...lineup.ids]};
    xi.ids[slot - 1] = jayant.id;
    const slots = xi.ids.map(id => id === jayant.id ? undefined : playersById.get(id));
    assert.ok(canCompleteDraft(slots, [squad]));
    assert.deepEqual(draftAvailability(slots, [jayant], []).placements.get(jayant.id), [slot]);
    assert.deepEqual(freeSlotMatches(slots, [jayant], slot), [jayant]);
    assert.equal(validateLineup(xi, "practice", ""), null);
    assert.deepEqual(readSharedXI(lineupCode(xi))?.ids, xi.ids);
  }
});

test("the fifth bowling option must be eligible even when all four lower slots are filled", () => {
  const xi = practiceLineup();
  delete xi.bowlingOrder;
  xi.ids[7] = jayant.id;
  xi.ids[8] = hardik.id;
  assert.equal(canBowl(hardik), false);
  assert.equal(validateLineup(xi, "practice", ""), null);
  const last = playersById.get("rcb-2016-c3a96caf")!;
  const slots = xi.ids.map((id, i) => i === 10 ? undefined : playersById.get(id));
  assert.equal(playsAt(last, 11), true);
  assert.equal(canBowl(last), false);
  assert.match(draftAvailability(slots, [last]).issues.get(last.id)!, /bowling option/);
  assert.deepEqual(freeSlotMatches(slots, [last], 11), []);
  assert.equal(completeDraft(slots)!.filter(canBowl).length, 5);
  xi.ids[10] = last.id;
  assert.match(validateLineup(xi, "practice", "")!, /five bowling options/);
});

test("the keeper cannot be stranded in the lower order", () => {
  const players = practiceLineup().ids.map(id => playersById.get(id)!);
  players[4] = hardik;
  players[5] = playersById.get("mi-2020-5b8c830e")!;
  const slots = players.map((p, index) => index < 7 ? p : undefined);
  assert.equal(canCompleteDraft(slots), false);
  assert.equal(completeDraft(slots), null);
});

test("a partial team cannot lock a specialist batter into the lower order", () => {
  const positions = battingPositions.map<Player | undefined>(() => undefined);
  const player = playersById.get("dc-2026-84d9c311")!;
  assert.ok(player.battingPositions.includes(8));
  positions[7] = player;
  assert.equal(canCompleteDraft(positions), false);
  assert.equal(completeDraft(positions), null);
});
