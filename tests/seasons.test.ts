import assert from "node:assert/strict";
import {test} from "node:test";
import {seasonXI, validateLineup} from "../lib/draft";
import {archiveSeasons} from "../lib/ipl-history";
import {matchPlayback, nextOverStep} from "../lib/match-playback";
import {eliteOpponentStrength, leagueMatches, qualifyingWins} from "../lib/rules";
import {simulateDuel, simulateTournament, type Match} from "../lib/simulation";
import {dailyLineup} from "./lineups";
import {verifyInnings} from "./verify-innings";

function checkMatch(match: Match) {
  const rounds = [match, ...(match.superOvers ?? [])];
  for (const round of rounds) {
    assert.ok(round.stats && round.opponentStats);
    verifyInnings(round.ours, round.stats, round.opponentStats);
    verifyInnings(round.theirs, round.opponentStats, round.stats);
    for (const players of [round.stats, round.opponentStats]) {
      assert.equal(players.length, 11);
      assert.ok(players.every(player => player.balls <= (round === match ? 24 : 6)));
    }
  }
  const frames = matchPlayback(match);
  const totals = rounds.flatMap(round => round.battingFirst === "theirs"
    ? [round.theirs, round.ours] : [round.ours, round.theirs]);
  let completed = 0;
  let i = 0;
  while (i < frames.length) {
    if (frames[i].complete) {
      const {runs, wickets, balls} = totals[completed++];
      assert.deepEqual(frames[i].score, {runs, wickets, balls});
    }
    if (i === frames.length - 1) break;
    const next = nextOverStep(frames, i);
    assert.ok(next > i && next < frames.length);
    i = next;
  }
  assert.equal(completed, totals.length);
}

test("all ordered Season XI pairs reconcile, including mirror matches", (t) => {
  const teams = archiveSeasons.slice().sort((a, b) => a.year - b.year).map(({year}) => seasonXI(year)!);
  let index = 0;
  let superOvers = 0;
  for (const home of teams) for (const away of teams) {
    const duel = simulateDuel(home, away, "audit/" + index++);
    assert.equal(duel.matches.length, 1);
    superOvers += duel.matches[0].superOvers?.length ?? 0;
    checkMatch(duel.matches[0]);
  }
  t.diagnostic(`${index} pairings including ${superOvers} Super Overs`);
});

test("365 reproducible Daily draws can finish and play through the correct playoff path", (t) => {
  const plans = ["balanced", "powerplay", "death"] as const;
  let games = 0;
  let superOvers = 0;
  for (let i = 0; i < 365; i++) {
    const day = new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10);
    const lineup = dailyLineup(day, "Test XI", i + 1);
    lineup.bowlingPlan = plans[i % plans.length];
    assert.equal(validateLineup(lineup, "daily", day), null, day);
    const {matches, leagueWins, wins, stage} = simulateTournament(lineup, day);
    const league = matches.slice(0, leagueMatches);
    assert.equal(league.length, leagueMatches, day);
    assert.ok(league.every(match => match.stage === "League stage"), day);
    assert.equal(leagueWins, league.filter(match => match.result === "Won").length, day);
    const playoffs = matches.slice(leagueMatches);
    const expected = leagueWins < qualifyingWins ? [] :
      playoffs[0]?.result === "Won" ? ["Semifinal", "Final"] : ["Semifinal"];
    assert.deepEqual(playoffs.map(match => match.stage), expected, day);
    assert.ok(playoffs.every(match => (match.opponentStrength ?? 0) >= eliteOpponentStrength), day);
    assert.equal(stage === "Champion", playoffs[1]?.result === "Won", day);
    assert.equal(wins, matches.filter(match => match.result === "Won").length, day);
    for (const match of matches) {
      superOvers += match.superOvers?.length ?? 0;
      checkMatch(match);
    }
    games += matches.length;
  }
  t.diagnostic(`${games} matches across 365 Daily drafts including ${superOvers} Super Overs`);
});
