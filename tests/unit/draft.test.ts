import assert from "node:assert/strict";
import {test} from "node:test";
import source from "../../data/ipl.json";
import {canCompleteDraft, completeDraft, getChallenge, playersById, squads, type Role, validateLineup} from "../../lib/draft";
import {playerRatings, seasonRating} from "../../lib/ratings";
import {dailyLineup, practiceLineup} from "../lineups";

test("the Daily Draft rolls over at midnight in India", () => {
  const midnight = Date.parse("2026-12-16T00:00:00+05:30");
  assert.equal(getChallenge(midnight - 1).day, "2026-12-15");
  assert.equal(getChallenge(midnight - 1).closesAt, midnight);
  assert.equal(getChallenge(midnight).day, "2026-12-16");
});

test("the validator checks historical positions and unique bowling slots", () => {
  const lineup = practiceLineup();
  const day = "2026-12-16";
  assert.equal(validateLineup(lineup, "practice", day), null);
  assert.match(validateLineup({...lineup, keeper: lineup.captain}, "practice", day) ?? "", /wicketkeeper/);
  const reversed = [...lineup.ids].reverse();
  assert.match(validateLineup({...lineup, ids: reversed}, "practice", day) ?? "", /did not bat/);
  const bowlingOrder = [...lineup.bowlingOrder!];
  bowlingOrder[0] = bowlingOrder[1];
  assert.match(validateLineup({...lineup, bowlingOrder}, "practice", day) ?? "", /bowling order/);
});

test("practice checks each pick against the roll, even when the XI is otherwise legal", () => {
  const xi = dailyLineup("2026-01-10", "Out of deck");
  assert.match(validateLineup(xi, "practice", "") ?? "", /rolled squad/);
});

test("a daily squad pick must belong to its recorded draw", () => {
  const day = "2026-12-16";
  const lineup = dailyLineup(day, "Daily test XI");
  const picks = lineup.draft!.picks;
  assert.equal(validateLineup(lineup, "daily", day), null);
  const outOfOrder = [picks[1], picks[0], ...picks.slice(2)];
  const modified = {...lineup, draft: {seed: day, picks: outOfOrder}};
  assert.match(validateLineup(modified, "daily", day) ?? "", /rolled squad/);
});

test("Free Draft availability agrees with constructing an XI, including tight keeper and bowling slots", () => {
  const xi = practiceLineup().ids.map((id) => playersById.get(id)!);
  const options = [...playersById.values()].filter((p) => p.matches && !p.overseas && p.role !== "WK");
  for (let i = 0; i < xi.length; i++) {
    for (const holes of [[i], [i, 4], [i, 4, 8], [i, 9, 10]]) {
      const slots = xi.map((p, j) => holes.includes(j) ? undefined : p);
      assert.equal(canCompleteDraft(slots), Boolean(completeDraft(slots)));
      if (!slots[4]) {
        slots[4] = options.find((p) => p.battingPositions.includes(5) && !xi.some((q) => q.person === p.person));
        assert.equal(canCompleteDraft(slots), Boolean(completeDraft(slots)));
      }
    }
  }
  assert.equal(squads.length, 166);
});

test("an outstanding season unlocks each rating range only at its first eligible match", () => {
  const raw = source.squads.find((s) => s.id === "rr-2026")!.players.find(({name}) => name === "Vaibhav Sooryavanshi")!;
  const standout = {...raw, role: raw.role as Role};
  const {baselines} = source;
  for (const [matches, ceiling] of [[1, 79], [2, 79], [3, 84], [4, 84], [5, 89], [6, 89],
    [7, 94], [11, 94], [12, 99]]) {
    const rating = seasonRating({...standout, matches}, baselines[2026]);
    assert.equal(rating.overall, ceiling, `${matches} matches`);
  }
  assert.ok([...playersById.values()].filter(({matches}) => !matches).every(({id}) => !playerRatings.has(id)));
});

test("every rated season keeps its earned 80/20 score up to the appearance ceiling", () => {
  for (const {id, matches} of playersById.values()) {
    if (!matches) continue;
    const {performance, impact, overall} = playerRatings.get(id)!;
    const earned = Math.round((performance * 4 + impact) / 5);
    const maximum = matches < 3 ? 79 : matches < 5 ? 84 : matches < 7 ? 89 : matches < 12 ? 94 : 99;
    assert.equal(overall, Math.min(earned, maximum), id);
  }
});

test("all player-seasons preserve their full-profile ratings and powerplay usage in the browser roster", () => {
  let seen = 0;
  const baselines: Record<string, number[][]> = source.baselines;
  for (const squad of source.squads) {
    for (const raw of squad.players) {
      const player = playersById.get(raw.id)!;
      const rating = raw.matches ? seasonRating({...raw, role: raw.role as Role}, baselines[squad.year]) : undefined;
      assert.deepEqual(playerRatings.get(raw.id), rating, raw.id);
      assert.equal(player.powerplayBalls, raw.bowling[0].reduce((sum, n) => sum + n, 0));
      assert.deepEqual(player.battingPositions, raw.battingPositions);
      assert.equal(player.name, raw.name);
      assert.equal(player.overseas, raw.overseas);
      assert.equal(player.role, raw.role);
      seen++;
    }
  }
  assert.equal(playersById.size, seen);
});
