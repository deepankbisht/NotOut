import {test} from "node:test";
import assert from "node:assert/strict";
import {matchPlayback, overScores, runRate} from "../../lib/match-playback";
import {matchReport} from "../../lib/match-report";
import {simulateTournament, type Match} from "../../lib/simulation";
import {tournamentFigures} from "../../lib/tournament-stats";
import {practiceLineup, practiceScenarios} from "../lineups";
import {clearRun, readRun, rememberPlayback, rememberRun} from "../../app/results/run-storage";

test("Warner's 516-run season and Pathirana's short season keep their ratings throughout the tournament", () => {
  // Historical fixtures are for the simulation only. A hand-picked team cannot enter via the game API.
  const xi = practiceLineup();
  const warner = "dc-2023-dcce6f09";
  const pathirana = "csk-2024-64839cb3";
  xi.ids[2] = xi.ids[0];
  xi.ids[0] = warner;
  xi.bowlingOrder = xi.bowlingOrder!.map(id => id === xi.ids[10] ? pathirana : id);
  xi.ids[10] = pathirana;
  const result = simulateTournament(xi, "season-figures");
  const rating = {role: "BAT", performance: 88, impact: 80, overall: 86};
  assert.ok(result.matches.length >= 14);
  const batter = result.playerRatings?.find(p => p.id === warner);
  const bowler = result.playerRatings?.find(p => p.id === pathirana);
  assert.equal(batter?.gamesRated, 14);
  assert.deepEqual(batter?.rating, rating);
  assert.equal(bowler?.gamesRated, 6);
  assert.equal(bowler?.rating?.overall, 89);
  for (const match of result.matches) {
    assert.deepEqual(match.stats.find(p => p.id === warner)?.rating, rating);
    assert.equal(match.stats.find(p => p.id === pathirana)?.rating?.overall, 89);
  }
});

test("a lower-order bowler without a batting appearance is included in a five-option rotation", () => {
  const xi = practiceLineup();
  delete xi.bowlingOrder;
  xi.ids[7] = "mi-2020-81049310";
  xi.ids[8] = "mi-2020-dbe50b21";
  const result = simulateTournament(xi, "rotation");
  assert.equal(result.lineup.bowlingOrder?.length, 5);
  assert.ok(!result.lineup.bowlingOrder?.includes(xi.ids[8]));
  assert.equal(result.matches[0].stats[7].id, xi.ids[7]);
});

test("replacing or clearing a tournament discards late playback updates", () => {
  const result = simulateTournament(practiceLineup(), "resume");
  const progress = {revealed: 3, automatic: true, speed: "Ultra fast" as const, live: {step: 22, paused: true}};
  rememberRun(result, "practice");
  rememberPlayback("practice", result, progress);
  assert.deepEqual(readRun("practice")?.playback, progress);
  assert.equal(readRun("daily"), undefined);
  const next = {...result};
  rememberRun(next, "practice");
  rememberPlayback("practice", result, progress);
  assert.equal(readRun("practice")?.playback, undefined);
  clearRun("practice");
  rememberPlayback("practice", next, progress);
  assert.equal(readRun("practice"), undefined);
});

test("download covers the current XIs and both tie-break rounds, with old saves labelled", () => {
  const result = simulateTournament(practiceLineup(), practiceScenarios.repeatSuperOver);
  const match = result.matches.find((m) => m.superOvers?.length === 2)!;
  const text = matchReport(result, match);
  assert.match(text, /^NotOut · /);
  for (const p of [...match.stats, ...match.opponentStats!]) {
    assert.ok(text.includes(p.name));
    assert.ok(!text.includes(p.id));
  }
  assert.ok(text.includes("Super Over 2"));
  const oneWide: Match = {...match,ours:{...match.ours,deliveries:["wide"]}};
  assert.match(matchReport({...result,matches:[oneWide]},oneWide),/Extras · 1 wide\n/);
  assert.equal(text.match(/· Bowling/g)?.length, 6);
  assert.ok(text.split("Super Over 2")[1].trimStart().startsWith(match.opponent));
  const old = {...match, opponentStats: undefined, superOvers: undefined, conditions: undefined,
    ours:{...match.ours, factors:undefined}, theirs:{...match.theirs, factors:undefined}};
  const legacy = matchReport({...result, matches: [old]}, old);
  assert.doesNotMatch(legacy, /won the toss|close-rating edge|undefined/);
  assert.match(legacy, /Batting figures unavailable/);
  assert.match(legacy, /Bowling figures unavailable/);
});

test("over comparison counts wides and partial overs without leaking the next ball", () => {
  const run = simulateTournament(practiceLineup(), practiceScenarios.leagueTie.seed);
  const match = run.matches[practiceScenarios.leagueTie.index];
  const frames = matchPlayback(match);
  for (const side of ["ours", "theirs"] as const) {
    const score = match[side];
    const events = frames.filter((f) => f.batting === side && !f.phase.startsWith("Super"));
    assert.equal(events[0].recent, undefined);
    events.slice(1).forEach((event, index) => {
      assert.deepEqual(event.recent, score.deliveries!.slice(Math.max(0, index - 5), index + 1));
    });
    assert.deepEqual(overScores(score).at(-1), events.at(-1)?.score);
    assert.equal(overScores({...score, deliveries: undefined})[0].wickets, null);
  }
  assert.deepEqual(overScores({runs: 8, balls: 7, wickets: 1, overs: [6, 2],
    deliveries: [0, "wide", 1, 4, 0, 0, "wicket", "wide", 1]}), [
    {runs: 6, balls: 6, wickets: 1}, {runs: 8, balls: 7, wickets: 1},
  ]);
  assert.equal(runRate(20, 0), "—");
  assert.equal(runRate(20, 15), "8.00");
});

test("tournament totals reconcile with both innings, excluding Super Overs and run outs from bowling wickets", () => {
  const {matches} = simulateTournament(practiceLineup(), practiceScenarios.repeatSuperOver);
  const {batting, bowling, fielding} = tournamentFigures(matches);
  assert.equal(batting.length, 11);
  assert.ok(matches.some((m) => m.superOvers?.length));
  assert.equal(batting.reduce((n, p) => n + p.runs, 0),
    matches.reduce((n, m) => n + m.ours.runs - m.ours.deliveries!.filter((d) => d === "wide").length, 0));
  assert.equal(batting.reduce((n, p) => n + p.outs, 0), matches.reduce((n, m) => n + m.ours.wickets, 0));
  assert.equal(bowling.reduce((n, p) => n + p.balls, 0), matches.reduce((n, m) => n + m.theirs.balls, 0));
  assert.equal(bowling.reduce((n, p) => n + p.wickets, 0) + fielding.reduce((n, p) => n + p.runOuts, 0),
    matches.reduce((n, m) => n + m.theirs.wickets, 0));
  for (const player of bowling) {
    const figures = matches.flatMap((m) => m.stats.filter((p) => p.id === player.id && (p.balls || p.conceded)));
    const best = figures.sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded)[0];
    assert.deepEqual(player.best, {wickets: best.wickets, conceded: best.conceded});
  }
});
