import {test} from "node:test";
import assert from "node:assert/strict";
import {bowlingPlans, scheduledOvers} from "../../lib/bowling-plan";
import {matchPlayback} from "../../lib/match-playback";
import {matchReport} from "../../lib/match-report";
import {playersById, readChallengeXI, readSharedXI, seasonXI, validateLineup} from "../../lib/draft";
import {challengeLink, lineupCode} from "../../lib/lineup-link";
import {simulateDuel, simulateTournament} from "../../lib/simulation";
import {practiceLineup} from "../lineups";

test("each plan schedules five legal four-over spells and keeps the old default", () => {
  for (const {rotation} of Object.values(bowlingPlans)) {
    assert.equal(rotation.length, 20);
    for (const slot of [0, 1, 2, 3, 4]) assert.equal(rotation.filter((i) => i === slot).length, 4);
    assert.ok(rotation.every((slot, i) => !i || slot !== rotation[i - 1]));
  }
  assert.deepEqual(scheduledOvers(undefined, 0), [1, 3, 17, 19]);
  assert.deepEqual(scheduledOvers("powerplay", 0), [1, 3, 5, 19]);
  assert.deepEqual(scheduledOvers("death", 1), [2, 16, 18, 20]);
  const lineup = practiceLineup();
  const before = simulateTournament(lineup, "same");
  const after = simulateTournament({...lineup, bowlingPlan: "powerplay"}, "same");
  assert.deepEqual(before.matches.slice(0, 14).map(m => m.opponent), after.matches.slice(0, 14).map(m => m.opponent));
  assert.notDeepEqual(before.matches[0].theirs, after.matches[0].theirs);
});

test("scouting a default rotation shows the bowlers the friendly will use", () => {
  const rival = {...practiceLineup(), bowlingOrder: undefined};
  const challenge = readChallengeXI(lineupCode(rival));
  const result = simulateDuel(practiceLineup(), rival, "scout");
  assert.deepEqual(challenge?.bowlingOrder, result.rival!.bowlingOrder);
  const custom = practiceLineup();
  assert.deepEqual(readChallengeXI(lineupCode(custom))?.bowlingOrder, custom.bowlingOrder);
});

test("challenge codes preserve the XI and tactics, never names or roll history", () => {
  const xi = {...practiceLineup("Hidden"), bowlingPlan: "death" as const, draft: {seed: "private", picks: []}};
  const link = challengeLink(xi);
  assert.doesNotMatch(link, /Hidden|private/);
  assert.equal(new URL(link, "https://example.com").searchParams.get("challenge"), lineupCode(xi));
  assert.deepEqual(readSharedXI(lineupCode(xi)), {...practiceLineup("My IPL XI"), bowlingPlan: "death"});
  for (const plan of ["__proto__", "constructor", "death~", ""]) {
    assert.equal(readSharedXI(lineupCode(practiceLineup()) + "~" + plan), null);
  }
});

test("friendlies keep overlapping XIs separate and use each captain’s own plan", () => {
  const xi = practiceLineup();
  const run = simulateDuel({...xi, bowlingPlan: "death"}, {...xi, bowlingPlan: "powerplay"}, "friendly");
  assert.equal(run.matches.length, 1);
  assert.equal(run.standings.length, 0);
  const match = run.matches[0];
  assert.equal(match.stage, "Head-to-head");
  assert.notEqual(match.margin, "Higher league seed");
  assert.equal(match.stats.length, 11);
  assert.equal(match.opponentStats?.length, 11);
  const third = xi.bowlingOrder![2];
  assert.equal(match.stats.find(p => p.id === third)?.firstBowlingOver, 2);
  assert.equal(match.opponentStats?.find(p => p.id === third)?.firstBowlingOver, 6);
  assert.equal(match.stats.reduce((n, p) => n + p.balls, 0), match.theirs.balls);
  assert.equal(match.opponentStats?.reduce((n, p) => n + p.balls, 0), match.ours.balls);
});

test("the live bowler follows each plan through wides and the end of an over", () => {
  const xi = practiceLineup();
  const result = simulateDuel({...xi, bowlingPlan: "powerplay"}, {...xi, bowlingPlan: "death"}, "live");
  const match = result.matches[0];
  const frames = matchPlayback(match);
  for (const side of ["ours", "theirs"] as const) {
    const rotation = side === "ours" ? bowlingPlans.death.rotation : bowlingPlans.powerplay.rotation;
    const rows = side === "ours" ? match.opponentStats! : match.stats;
    const steps = frames.filter(f => f.batting === side && !f.phase.startsWith("Super"));
    for (const frame of steps) {
      const ballsBefore = frame.score.balls - Number(frame.pace !== "start" && frame.recent?.at(-1) !== "wide");
      const id = xi.bowlingOrder![rotation[Math.floor(ballsBefore / 6)]];
      assert.equal(frame.bowler, rows.find(p => p.id === id)?.name);
    }
  }
  const report = matchReport(result, match);
  assert.match(report, /Scheduled overs 1, 3, 5, 19/);
  assert.match(report, /Scheduled overs 2, 16, 18, 20/);
});

test("every archive year gives a playable season XI with no players from another year", () => {
  for (let year = 2008; year <= 2026; year++) {
    const xi = seasonXI(year);
    assert.ok(xi);
    assert.ok(xi.ids.every(id => playersById.get(id)?.year === year));
    assert.equal(validateLineup(xi, "practice", ""), null);
    assert.deepEqual(readChallengeXI(lineupCode(xi)), xi);
  }
  assert.equal(seasonXI(2007), null);
  assert.equal(readChallengeXI("bad"), null);
});
