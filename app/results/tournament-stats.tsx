import {useMemo, useState} from "react";
import {ChevronDown} from "lucide-react";
import {formatOvers, runRate} from "../../lib/match-playback";
import type {Match} from "../../lib/simulation";
import {tournamentFigures} from "../../lib/tournament-stats";

const disciplines = ["Batting", "Bowling", "Fielding"] as const;

export function TournamentStats({matches}: {matches: Match[]}) {
  const [view, setView] = useState<typeof disciplines[number]>("Batting");
  const {batting, bowling, fielding} = useMemo(() => tournamentFigures(matches), [matches]);
  if (!batting.length) return null;
  const runs = batting[0].runs;
  const wickets = bowling[0]?.wickets;
  return <details className="panel tournament-stats">
    <summary>
      <strong>Tournament stats</strong>
      <span>Most runs <b>{batting.filter((p) => p.runs === runs).map((p) => p.name).join(", ")} · {runs}</b></span>
      {wickets > 0 && <span>Most wickets <b>{bowling.filter((p) => p.wickets === wickets).map((p) => p.name).join(", ")} · {wickets}</b></span>}
      <ChevronDown size={17} />
    </summary>
    <div className="stats-heading">
      <div className="segments" role="group" aria-label="Tournament discipline">
        {disciplines.map((item) => <button key={item} aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}
      </div>
      <span>Your XI · {matches.length} matches · Excludes Super Overs</span>
    </div>
    <div className="table-scroll">
      <table className="performance-table" aria-label={`Tournament ${view.toLowerCase()}`}>
        <thead><tr><th scope="col">Player</th>
          {view === "Batting" ? <>
            <th scope="col"><abbr title="Innings">Inn</abbr></th><th scope="col">Runs</th>
            <th scope="col"><abbr title="Highest score, * means not out">HS</abbr></th>
            <th scope="col"><abbr title="Batting average">Avg</abbr></th><th scope="col"><abbr title="Strike rate">SR</abbr></th>
          </> : view === "Bowling" ? <>
            <th scope="col"><abbr title="Overs">Ov</abbr></th><th scope="col"><abbr title="Wickets">W</abbr></th>
            <th scope="col"><abbr title="Runs conceded">R</abbr></th><th scope="col">Best</th><th scope="col">Econ</th>
          </> : <>
            <th scope="col">Catches</th><th scope="col">Stumpings</th><th scope="col">Run outs</th>
          </>}
        </tr></thead>
        <tbody>{(view === "Batting" ? batting : view === "Bowling" ? bowling : fielding).map((p) =>
          <tr key={p.id}><th scope="row">{p.name}</th>
            {view === "Batting" ? <>
              <td>{p.innings}</td><td className="rating-cell">{p.runs}</td><td>{p.innings ? p.high + (p.unbeaten ? "*" : "") : "—"}</td>
              <td>{p.outs ? (p.runs / p.outs).toFixed(2) : "—"}</td><td>{p.faced ? (p.runs * 100 / p.faced).toFixed(2) : "—"}</td>
            </> : view === "Bowling" ? <>
              <td>{formatOvers(p.balls)}</td><td className="rating-cell">{p.wickets}</td><td>{p.conceded}</td>
              <td>{p.best?.wickets}/{p.best?.conceded}</td><td>{runRate(p.conceded, p.balls)}</td>
            </> : <><td>{p.catches}</td><td>{p.stumpings}</td><td>{p.runOuts}</td></>}
          </tr>)}</tbody>
      </table>
    </div>
  </details>;
}
