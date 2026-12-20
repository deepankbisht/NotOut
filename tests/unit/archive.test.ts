import assert from "node:assert/strict";
import {test} from "node:test";
import {squadsById} from "../../lib/draft";
import {archiveMatchCount, archiveSeasons, archiveTeams, getScorecard, getSeasonPlayers} from "../../lib/ipl-history";

test("each published squad matches the season statistics used in the draft", () => {
  assert.deepEqual(archiveSeasons.map(({year}) => year), Array.from({length: 19}, (_, i) => 2026 - i));
  assert.equal(archiveTeams.size, 166);
  for (const team of archiveTeams.values()) {
    const squad = squadsById.get(team.id)!;
    const profiles = new Map(getSeasonPlayers(team).map((player) => [player.person, player]));
    assert.equal(squad.players.length, team.players, team.id);
    assert.equal(profiles.size, team.players, team.id);
    for (const player of squad.players) {
      const stats = profiles.get(player.person)!;
      for (const key of ["matches", "runs", "balls", "wickets", "delivered", "conceded", "catches", "stumpings"] as const) {
        assert.equal(player[key], stats[key], `${player.id} ${key}`);
      }
    }
  }
});

test("switching between matches reuses a season file without mixing seasons", () => {
  const [latest, previous] = archiveSeasons;
  const first = getScorecard(latest.year, latest.matches[0]);
  const other = getScorecard(previous.year, previous.matches[0]);
  assert.notEqual(first, other);
  assert.notEqual(first, getScorecard(latest.year, latest.matches[1]));
  assert.equal(first, getScorecard(latest.year, latest.matches[0]));
});

test("every archived match has a scorecard with consistent innings totals", () => {
  assert.equal(archiveMatchCount, 1243);
  for (const season of archiveSeasons) {
    for (const match of season.matches) {
      const card = getScorecard(season.year, match);
      assert.ok(card, match.id);
      for (const {score, batting, bowling, extras, overs, dismissals} of card.innings) {
        assert.ok(match.teams.includes(score.team), match.id);
        const extraRuns = Object.values(extras).reduce((sum, runs) => sum + runs, 0);
        assert.equal(batting.reduce((sum, batter) => sum + batter.runs, extraRuns), score.runs, match.id);
        assert.equal(bowling.reduce((sum, bowler) => sum + bowler.balls, 0), score.balls, match.id);
        assert.equal(dismissals.length, score.wickets, match.id);
        if (overs.length) {
          assert.equal(overs.at(-1)?.runs, score.runs, match.id);
          assert.equal(overs.at(-1)?.wickets, score.wickets, match.id);
        }
      }
    }
  }
});
