import assert from "node:assert/strict";
import type {Innings, Performance} from "../lib/simulation";

function total(rows: Performance[], field: "faced" | "runs" | "balls" | "conceded" | "wickets" | "runOuts" | "fours" | "sixes" | "wides" | "maidens") {
  return rows.reduce((sum, player) => sum + (player[field] ?? 0), 0);
}

export function verifyInnings(innings: Innings, batting: Performance[], bowling: Performance[]) {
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
