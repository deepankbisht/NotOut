import type {Match, Performance} from "./simulation";

export const hasBatted = (p: Performance) => Boolean(p.batted || p.faced || p.out);
export const hasBowled = (p: Performance) => Boolean(p.balls || p.conceded);

function playerFigures({name, id}: Performance) {
  return {name, id, innings: 0, runs: 0, faced: 0, outs: 0, high: 0, unbeaten: false,
    balls: 0, conceded: 0, wickets: 0, best: undefined as {wickets: number; conceded: number} | undefined,
    catches: 0, stumpings: 0, runOuts: 0};
}

// Sum regulation innings only. Group by ID, even if an old scorecard
// listed players in a different order. Rates use totals, not per-game averages.
export function tournamentFigures(matches: Match[]) {
  const players = new Map<string, ReturnType<typeof playerFigures>>();
  for (const match of matches) {
    for (const p of match.stats) {
      const row = players.get(p.id) ?? playerFigures(p);
      players.set(p.id, row);
      if (hasBatted(p)) {
        if (!row.innings || p.runs > row.high || (p.runs === row.high && !p.out)) {
          row.high = p.runs;
          row.unbeaten = !p.out;
        }
        row.innings++;
        row.runs += p.runs;
        row.faced += p.faced;
        row.outs += Number(p.out);
      }
      if (hasBowled(p)) {
        row.balls += p.balls;
        row.wickets += p.wickets;
        row.conceded += p.conceded;
        if (!row.best || p.wickets > row.best.wickets || (p.wickets === row.best.wickets && p.conceded < row.best.conceded)) {
          row.best = {wickets: p.wickets, conceded: p.conceded};
        }
      }
      row.catches += p.catches ?? 0;
      row.stumpings += p.stumpings ?? 0;
      row.runOuts += p.runOuts ?? 0;
    }
  }
  const rows = [...players.values()];
  const fielded = (p: typeof rows[number]) => p.catches + p.stumpings + p.runOuts;
  return {
    batting: [...rows].sort((a, b) => b.runs - a.runs || b.high - a.high),
    bowling: rows.filter((p) => p.best).sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded),
    fielding: rows.sort((a, b) => fielded(b) - fielded(a)),
  };
}
