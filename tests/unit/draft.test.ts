import assert from "node:assert/strict";
import {test} from "node:test";
import {baselines, getChallenge, playersById, squadsById, validateLineup} from "../../lib/draft";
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
  const standout = squadsById.get("rr-2026")!.players.find(({name}) => name === "Vaibhav Sooryavanshi")!;
  assert.equal(seasonRating({...standout, matches: 11}, baselines[2026]).overall, 94);
  assert.ok(seasonRating({...standout, matches: 12}, baselines[2026]).overall >= 95);
  const regular = [...playersById.values()].find(({matches, id}) => matches === 12 && playerRatings.get(id)!.overall < 90);
  assert.ok(regular);
  assert.ok([...playersById.values()].filter(({matches}) => !matches).every(({id}) => !playerRatings.has(id)));
});
