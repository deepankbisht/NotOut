import assert from "node:assert/strict";
import {test} from "node:test";
import {formatOvers, matchPlayback, nextOverStep} from "../../lib/match-playback";
import {scoreTournament, simulateTournament, type Innings, type Match, type Performance} from "../../lib/simulation";
import {practiceLineup} from "../lineups";

const seed = "19d47426-8e19-483e-81df-d57bfe8e9ce8";

function total(rows: Performance[], field: "faced" | "runs" | "balls" | "conceded" | "wickets" | "runOuts" | "fours" | "sixes" | "wides" | "maidens") {
  return rows.reduce((sum, player) => sum + (player[field] ?? 0), 0);
}

function verifyInnings(innings: Innings, batting: Performance[], bowling: Performance[]) {
  const deliveries = innings.deliveries!;
  const wides = deliveries.filter((delivery) => delivery === "wide").length;
  assert.equal(total(batting, "runs") + wides, innings.runs);
  assert.equal(total(batting, "faced"), innings.balls);
  assert.equal(batting.filter((player) => player.out && player.dismissal).length, innings.wickets);
  assert.equal(total(batting, "fours"), deliveries.filter((delivery) => delivery === 4).length);
  assert.equal(total(batting, "sixes"), deliveries.filter((delivery) => delivery === 6).length);
  assert.equal(total(bowling, "conceded"), innings.runs);
  assert.equal(total(bowling, "balls"), innings.balls);
  assert.equal(total(bowling, "wickets") + total(bowling, "runOuts"), innings.wickets);
  assert.equal(total(bowling, "wides"), wides);
  const maidens = innings.overs.filter((runs, index) => runs === 0 && (index + 1) * 6 <= innings.balls).length;
  assert.equal(total(bowling, "maidens"), maidens);
}

test("both XIs' figures reconcile with every match in the known winning tournament", () => {
  const lineup = practiceLineup();
  const run = simulateTournament(lineup, seed);
  assert.equal(run.stage, "Champion");
  assert.equal(run.matches.length, 16);
  assert.deepEqual(run, simulateTournament(lineup, seed));

  for (const match of run.matches) {
    assert.equal(match.stats.length, 11);
    assert.equal(match.opponentStats?.length, 11);
    verifyInnings(match.ours, match.stats, match.opponentStats!);
    verifyInnings(match.theirs, match.opponentStats!, match.stats);
  }
  const final = run.matches.at(-1)!;
  assert.equal(final.opponent, "Mumbai Indians 2019");
  assert.deepEqual([final.ours.runs, final.ours.wickets, final.theirs.runs, final.theirs.wickets], [140, 4, 139, 10]);
});

test("a saved tournament without opponent figures still scores and plays back", () => {
  const lineup = practiceLineup();
  const run = simulateTournament(lineup, seed);
  const legacy: Match[] = run.matches.map(({opponentStats, opponentKeeper, ...match}) => ({
    ...match,
    ours: {...match.ours, deliveries: undefined},
    theirs: {...match.theirs, deliveries: undefined},
  }));
  const rescored = scoreTournament(lineup, legacy);
  assert.equal(rescored.teamRating, run.teamRating);
  assert.equal(rescored.matches[0].opponentStats, undefined);
  assert.equal(matchPlayback(rescored.matches[0]).at(-1)?.complete, true);
});

test("a wide adds a run without using a ball and Ultra fast reaches the correct completed frame", () => {
  const match: Match = {
    stage: "League stage", opponent: "Opposition", result: "Won", margin: "10 wickets",
    battingFirst: "theirs", stats: [],
    theirs: {runs: 7, wickets: 1, balls: 4, overs: [7], deliveries: ["wide", 4, "wicket", 2, 0]},
    ours: {runs: 8, wickets: 0, balls: 2, overs: [8], deliveries: [6, 2]},
  };
  const frames = matchPlayback(match);
  assert.deepEqual(frames[1].score, {runs: 1, wickets: 0, balls: 0});
  const chase = frames.find((frame) => frame.phase === "Chase")!;
  assert.equal(chase.target, 8);
  assert.equal(formatOvers(107), "17.5");
  let step = 0;
  while (step < frames.length - 1) {
    const next = nextOverStep(frames, step);
    assert.ok(next > step && next < frames.length);
    step = next;
  }
  assert.deepEqual(frames[step].scores.ours, {runs: 8, wickets: 0, balls: 2});
});
