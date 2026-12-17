import assert from "node:assert/strict";
import {test} from "node:test";
import source from "../../data/ipl.json";
import {getChallenge, playersById, type Role, validateLineup} from "../../lib/draft";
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

test("a daily squad pick must belong to its recorded draw", () => {
  const day = "2026-12-16";
  const lineup = dailyLineup(day, "Daily test XI");
  const picks = lineup.draft!.picks;
  assert.equal(validateLineup(lineup, "daily", day), null);
  const outOfOrder = [picks[1], picks[0], ...picks.slice(2)];
  const modified = {...lineup, draft: {seed: day, picks: outOfOrder}};
  assert.match(validateLineup(modified, "daily", day) ?? "", /rolled squad/);
});

test("a 95+ rating requires both sufficient appearances and a qualifying score", () => {
  const raw = source.squads.find((s) => s.id === "rr-2026")!.players.find(({name}) => name === "Vaibhav Sooryavanshi")!;
  const standout = {...raw, role: raw.role as Role};
  const {baselines} = source;
  assert.equal(seasonRating({...standout, matches: 11}, baselines[2026]).overall, 94);
  assert.ok(seasonRating({...standout, matches: 12}, baselines[2026]).overall >= 95);
  const regular = [...playersById.values()].find(({matches, id}) => matches === 12 && playerRatings.get(id)!.overall < 90);
  assert.ok(regular);
  assert.ok([...playersById.values()].filter(({matches}) => !matches).every(({id}) => !playerRatings.has(id)));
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
