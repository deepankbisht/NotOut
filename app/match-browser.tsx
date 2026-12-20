"use client";

import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {ChevronRight} from "lucide-react";

type Team = {id: string; name: string; short: string};
type Row = {
  href: string; label: string; date: string; day: string; result: string; venue: string | null;
  playoffs: boolean; teams: {id: string; score?: string}[];
};

export function MatchBrowser({teams, rows, squad}: {teams: Team[]; rows: Row[]; squad?: string}) {
  const byId = new Map(teams.map((team) => [team.id, team]));
  function filters(query: Pick<URLSearchParams, "get">) {
    const selected = (key: string) => byId.get(query.get(key) ?? "")?.id ?? "";
    const team = squad ?? selected("team");
    const opponent = selected("opponent");
    const stage = ["league", "playoffs"].find((value) => value === query.get("stage")) ?? "";
    return {team, opponent: opponent === team ? "" : opponent, stage};
  }
  const {team, opponent, stage} = filters(useSearchParams());
  const filtered = (!squad && team) || opponent || stage;
  const visible = rows.filter((row) =>
    (!team || row.teams.some(({id}) => id === team)) &&
    (!opponent || row.teams.some(({id}) => id === opponent)) &&
    (!stage || row.playoffs === (stage === "playoffs")));

  function update(key?: "team" | "opponent" | "stage", value = "") {
    // replaceState is synchronous. The router may still be rendering the previous filter.
    const current = new URLSearchParams(key ? window.location.search : "");
    if (key) current.set(key, value);
    const next = filters(current);
    const params = new URLSearchParams();
    if (!squad && next.team) params.set("team", next.team);
    if (next.opponent) params.set("opponent", next.opponent);
    if (next.stage) params.set("stage", next.stage);
    const search = params.toString() ? "?" + params : "";
    window.history.replaceState(null, "", window.location.pathname + search + "#matches");
  }

  const option = ({id, name}: Team) => <option key={id} value={id}>{name}</option>;
  return <>
    <div className="match-filters" role="group" aria-label="Match filters">
      {!squad && <select aria-label="Filter by team" value={team}
        onChange={(e) => update("team", e.target.value)}>
        <option value="">All teams</option>{teams.map(option)}
      </select>}
      <select aria-label="Filter by opponent" value={opponent}
        onChange={(e) => update("opponent", e.target.value)}>
        <option value="">Any opponent</option>{teams.filter(({id}) => id !== team).map(option)}
      </select>
      <select aria-label="Match stage" value={stage} onChange={(e) => update("stage", e.target.value)}>
        <option value="">All stages</option><option value="league">League</option><option value="playoffs">Playoffs</option>
      </select>
      <span role="status">{visible.length} of {rows.length} matches</span>
      {filtered && <button className="quiet" type="button" onClick={() => update()}>Clear filters</button>}
    </div>
    {!visible.length ? <p className="panel inline-empty">No matches for these teams and stage.</p> :
      <ul className="panel archive-matches">
        {visible.map((match) => <li key={match.href}>
          <Link className="archive-match-row" href={match.href} prefetch={false}>
            <span className="archive-match-date">
              <b>{match.label}</b><time dateTime={match.date}>{match.day}</time>
            </span>
            <span className="archive-match-teams">
              {match.teams.map(({id, score}) => <span key={id}>
                <strong>{byId.get(id)?.short}</strong>{score && <span>{score}</span>}
              </span>)}
            </span>
            <span className="archive-match-outcome"><b>{match.result}</b><span>{match.venue}</span></span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>)}
      </ul>}
  </>;
}
