import {test} from "node:test";
import assert from "node:assert/strict";
import {practiceLineup} from "../lineups";
import {simulateTournament} from "../../lib/simulation";
import {runTournament, closeWorkers, admission, QueueFull, dailySubmission} from "../../lib/workers";

test("only identical day and browser share pending work, and rejected jobs can be retried", async () => {
  let started = 0;
  const submit = async () => ({json: String(++started)});
  const results = await Promise.all([
    dailySubmission("2026-01-01", "a", submit), dailySubmission("2026-01-01", "a", submit),
    dailySubmission("2026-01-01", "b", submit), dailySubmission("2026-01-02", "a", submit),
  ]);
  assert.deepEqual(results.map((r) => r.json), ["1", "1", "2", "3"]);
  await assert.rejects(dailySubmission("2026-01-01", "a", async () => { throw new QueueFull(); }), QueueFull);
  assert.equal((await dailySubmission("2026-01-01", "a", submit)).json, "4");
});

test("admission bounds the queue, preserves FIFO order and recovers after errors", async () => {
  const enter = admission(1, 2);
  const order: number[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const first = enter(async () => { await gate; throw new Error("job failed"); });
  const second = enter(async () => order.push(2));
  const third = enter(async () => order.push(3));
  await assert.rejects(enter(async () => order.push(4)), QueueFull);
  release();
  await assert.rejects(first, /job failed/);
  await Promise.all([second, third]);
  assert.deepEqual(order, [2, 3]);
});

test("worker results preserve every score, lineup and seed across overlapping jobs", async (t) => {
  t.after(closeWorkers);
  const jobs = Array.from({length: 10}, (_, index) => {
    const lineup = practiceLineup("Worker " + index);
    lineup.captain = lineup.ids[index];
    return {lineup, seed: index === 8 ? "2026-12-18" : "2026-12-17"};
  });
  const expected = jobs.map(({lineup, seed}) => simulateTournament(lineup, seed));
  const actual = await Promise.all(jobs.map(runTournament));
  actual.forEach((row, index) => {
    assert.deepEqual(JSON.parse(row.json), JSON.parse(JSON.stringify(expected[index])));
    assert.equal(row.wins, expected[index].wins);
    assert.equal(row.teamRating, expected[index].teamRating);
  });
});
