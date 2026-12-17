import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync, rmSync, statSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {leagueVersion} from "../../lib/rules";
import {simulateTournament} from "../../lib/simulation";
import {practiceLineup} from "../lineups";
import {currentPosition, findRun, rankings, saveRun, claimLegacyBrowser, sessionKey} from "../../lib/leaderboard";
import {issueSession} from "../../lib/browser-session";

test("existing boards accept live entries, break ties by NRR and hide open-day lineups", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "cricket-board-"));
  process.env.CRICKET_DB_PATH = join(folder, "test.sqlite");
  t.after(() => rmSync(folder, {recursive: true, force: true}));
  const yesterday = "2026-12-16";
  const today = "2026-12-17";
  const original = simulateTournament(practiceLineup("Original"), "board");
  const db = new DatabaseSync(process.env.CRICKET_DB_PATH);
  db.exec(`CREATE TABLE league_entries(version TEXT, day TEXT, browser TEXT, team_name TEXT,
    stage TEXT, wins INTEGER, league_wins INTEGER, team_rating REAL, result TEXT, PRIMARY KEY (version,day,browser));
    PRAGMA user_version=3;`);
  const originalId = randomUUID();
  db.prepare("INSERT INTO league_entries VALUES (?,?,?,?,?,?,?,?,?)").run(leagueVersion, yesterday, originalId,
    original.name, original.stage, original.wins, original.leagueWins, original.teamRating, JSON.stringify(original));
  db.close();
  const nrr = original.standings.find((row) => row.yours)!.nrr;
  const stronger = {...original, name: "Stronger", standings: original.standings.map((row) =>
    row.yours ? {...row, nrr: nrr + 1} : row)};
  saveRun(today, "second", stronger);
  const session = issueSession(sessionKey(), "test");
  assert.equal(claimLegacyBrowser(randomUUID(), session.id), false);
  assert.equal(claimLegacyBrowser(originalId, session.id), true);
  assert.equal(claimLegacyBrowser(originalId, "other"), false);
  assert.equal(findRun(yesterday, originalId), null);
  if (process.platform !== "win32") {
    for (const suffix of ["", "-wal", "-shm"]) {
      assert.equal(statSync(process.env.CRICKET_DB_PATH + suffix).mode & 0o077, 0);
    }
  }
  saveRun(today, "third", {...stronger, name: "Tied"});
  const all = rankings(today, "second", "all");
  assert.deepEqual(all.rankings.map((r) => r.rank), [1, 1, 3]);
  assert.equal(all.total, 3);
  assert.equal(all.rankings[0].mine, true);
  assert.equal(all.rankings[0].lineup, undefined);
  const previous = all.rankings[2];
  assert.equal(previous.lineup?.length, 11);
  assert.equal(previous.lineup?.[0].year, 2018);
  assert.equal(previous.lineup?.[0].captain, true);
  assert.deepEqual(previous.lineup?.map(({id}) => id), original.lineup.ids);
  assert.deepEqual(previous.lineup?.filter((p) => p.bowlingSlot)
    .sort((a, b) => a.bowlingSlot - b.bowlingSlot).map((p) => p.id), original.lineup.bowlingOrder);
  assert.equal(rankings(today, "second", "all", true).rankings.every((row) => !row.lineup), true);
  assert.equal(findRun(yesterday, session.id)?.name, original.name);
  assert.equal(rankings(today, "second", "daily").total, 2);
  assert.equal(rankings("2026-12-18", "second", "daily").total, 0);
  assert.equal(rankings("2026-12-18", "second", "all").rankings[0].lineup?.length, 11);
  saveRun("2026-12-18", "second", original);
  assert.deepEqual(currentPosition("2026-12-18", "second", "all"), {rank: 3, total: 4});
  assert.deepEqual(currentPosition("2026-12-18", "second", "daily"), {rank: 1, total: 1});
  assert.equal(rankings("2026-12-18", "second", "all").rankings.find((row) => row.mine)?.rank, 1);
});
