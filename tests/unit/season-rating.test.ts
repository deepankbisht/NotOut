import assert from "node:assert/strict";
import {test} from "node:test";
import source from "../../data/ipl.json";
import {seasonRating, type SeasonProfile} from "../../lib/season-rating";

const baselines: Record<number, number[][]> = source.baselines;

function season(id: string, name: string) {
  const squad = source.squads.find(s => s.id === id)!;
  const player = squad.players.find(p => p.name === name)!;
  const rate = (changes: Partial<SeasonProfile> = {}) =>
    seasonRating({...player, role: player.role as SeasonProfile["role"], ...changes}, baselines[squad.year]).overall;
  return {player, rate};
}

test("a sustained run-scoring season earns credit without equating it to a record season", () => {
  const {player, rate} = season("dc-2023", "David Warner");
  assert.equal(player.runs, 516);
  assert.ok(rate() >= 85 && rate() < 95, `516 runs in 14 matches earned ${rate()}`);
  assert.ok(season("srh-2016", "David Warner").rate() > rate());
  assert.ok(season("srh-2021", "David Warner").rate() < rate());
  assert.ok(season("srh-2016", "Shikhar Dhawan").rate() >= 80);
});

test("all-rounders keep the value of their main discipline when the other is barely used", () => {
  const marsh = season("lsg-2025", "Mitchell Marsh");
  assert.equal(marsh.player.delivered, 0);
  assert.equal(marsh.rate(), marsh.rate({role: "BAT"}));
  const gayle = season("rcb-2012", "Chris Gayle");
  const rashid = season("srh-2020", "Rashid Khan");
  assert.ok(gayle.rate() >= 95);
  assert.ok(rashid.rate() >= 90);
  assert.ok(season("csk-2013", "Dwayne Bravo").rate() >= 95);
});

test("productive contributions in both disciplines and behind the stumps count", () => {
  const jadeja = season("csk-2025", "Ravindra Jadeja");
  assert.ok(jadeja.rate() > Math.max(jadeja.rate({role: "BAT"}), jadeja.rate({role: "BOWL"})));
  const keeper = season("csk-2019", "MS Dhoni");
  assert.ok(keeper.rate() > keeper.rate({catches: 0, stumpings: 0}));
  assert.ok(season("rr-2022", "Jos Buttler").rate() >= 95);
});

test("equal per-match figures earn more over a longer season, separately for bat and ball", () => {
  const rate = (matches: number, role: "BAT" | "BOWL") => {
    const phase = (counts: number[]) => [counts.map(n => n * matches), Array(8).fill(0), Array(8).fill(0)];
    return seasonRating({
      role, matches, runs: matches * 30, balls: matches * 24, wickets: matches, delivered: matches * 24,
      batting: phase([8, 10, 0, 0, 5, 0, 0, 1]), bowling: phase([10, 8, 0, 0, 5, 0, 0, 1]),
      catches: 0, stumpings: 0,
    }, baselines[2023]);
  };
  for (const role of ["BAT", "BOWL"] as const) {
    assert.ok(rate(14, role).performance > rate(7, role).performance);
  }
});

test("a specialist's rating responds only to the relevant discipline and its phase benchmarks", () => {
  const {player, rate} = season("dc-2023", "David Warner");
  const rashid = season("srh-2020", "Rashid Khan");
  assert.equal(rate(), rate({wickets: 20, delivered: rashid.player.delivered, bowling: rashid.player.bowling}));
  const specialist = rashid.rate({role: "BOWL"});
  assert.equal(specialist, rashid.rate({role: "BOWL", runs: player.runs, balls: player.balls, batting: player.batting}));
  const expensive = rashid.player.bowling.map(counts => {
    const changed = counts.slice();
    const boundaries = Math.min(5, changed[0]);
    changed[0] -= boundaries;
    changed[4] += boundaries;
    return changed;
  });
  assert.ok(specialist > rashid.rate({role: "BOWL", bowling: expensive}));
});
