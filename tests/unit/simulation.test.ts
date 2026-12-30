import assert from "node:assert/strict";
import {test} from "node:test";
import {formatOvers, matchPlayback, nextOverStep} from "../../lib/match-playback";
import {scoreTournament, simulateTournament, type Match, type Performance} from "../../lib/simulation";
import {verifyInnings} from "../verify-innings";
import {practiceLineup, practiceScenarios} from "../lineups";
import {qualificationStatus} from "../../lib/rules";

test("qualification follows completed matches and stops asking for impossible wins", () => {
  assert.equal(qualificationStatus(0, 0), "Need 8 wins from 14 matches");
  assert.equal(qualificationStatus(11, 6), "Need 2 wins from 3 matches");
  assert.equal(qualificationStatus(13, 7), "Need 1 win from 1 match");
  assert.equal(qualificationStatus(7, 0), "Out of semifinal contention");
  assert.equal(qualificationStatus(14, 7), "Out of semifinal contention");
  assert.equal(qualificationStatus(8, 8), "Semifinal qualified");
  assert.equal(qualificationStatus(14, 11), "Semifinal qualified");
});

const seed = practiceScenarios.champion;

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
  assert.equal(final.opponent, "Rajasthan Royals 2008");
  assert.deepEqual([final.ours.runs, final.ours.wickets, final.theirs.runs, final.theirs.wickets], [169, 4, 165, 4]);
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

test("a level league game goes to the chasing XI first in a Super Over and counts once", () => {
  const run = simulateTournament(practiceLineup(), practiceScenarios.leagueTie.seed);
  const match = run.matches[practiceScenarios.leagueTie.index];
  assert.equal(match.ours.runs, match.theirs.runs);
  assert.equal(match.battingFirst, "ours");
  assert.ok(match.superOvers?.length);
  const round = match.superOvers[0];
  verifyInnings(round.ours, round.stats!, round.opponentStats!);
  verifyInnings(round.theirs, round.opponentStats!, round.stats!);
  const frames = matchPlayback(match).filter((frame) => frame.phase === "Super Over 1");
  assert.equal(frames[0].batting, "theirs");
  assert.equal(frames.at(-1)?.target, round.theirs.runs + 1);
  assert.equal(match.result, round.ours.runs > round.theirs.runs ? "Won" : "Lost");
  const league = run.matches.slice(0, 14);
  const row = run.standings.find((team) => team.yours)!;
  assert.equal(row.wins, league.filter((m) => m.result === "Won").length);
  const rate = (side: "ours" | "theirs") => 6 * league.reduce((n, m) => n + m[side].runs, 0)
    / league.reduce((n, m) => n + (m[side].wickets === 10 ? 120 : m[side].balls), 0);
  assert.ok(Math.abs(row.nrr - (rate("ours") - rate("theirs"))) < 1e-10);
});

test("repeat Super Overs alternate sides and bowlers, and dismissed batters stay out", () => {
  const match = simulateTournament(practiceLineup(), practiceScenarios.repeatSuperOver).matches.find((m) => (m.superOvers?.length ?? 0) > 1)!;
  const [one, two] = match.superOvers!;
  assert.notEqual(one.battingFirst, match.battingFirst);
  assert.notEqual(two.battingFirst, one.battingFirst);
  assert.equal(one.ours.runs, one.theirs.runs);
  assert.equal(one.ours.wickets, 2);
  for (const side of ["stats", "opponentStats"] as const) {
    const dismissed = one[side]!.filter((p) => p.out).map((p) => p.id);
    assert.ok(two[side]!.every((p) => !p.batted || !dismissed.includes(p.id)));
    const bowler = (rows: Performance[]) => rows.find((p) => p.balls || p.wides)!.id;
    assert.notEqual(bowler(one[side]!), bowler(two[side]!));
  }
  const legacy = {...match, superOvers: [{...one, battingFirst: undefined}]};
  assert.equal(matchPlayback(legacy).find((f) => f.phase === "Super Over 1")?.batting, "ours");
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
