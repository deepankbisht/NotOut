import {useMemo, useState} from "react";
import {Search} from "lucide-react";
import {draftAvailability, playersById, roles, roleNames, type Lineup, type Player} from "../lib/draft";
import {lineupRating, playerRatings} from "../lib/ratings";
import {teamScale} from "../lib/rules";

export function Strength({players, lineup, blind}: {players: Player[]; lineup: Lineup; blind: boolean}) {
  const score = players.length && !blind ? (teamScale * lineupRating(lineup)).toFixed(1) : "—";
  return <div className="xi-strength" role="group" aria-label="XI strength">
    <div className="strength-total">
      <span>{blind ? "Ratings hidden until results" : "XI strength"}</span>
      {!blind && <strong>{score}<small> / {teamScale}</small></strong>}
    </div>
    <div className="role-strength">
      {roles.map((role) => {
        const group = players.filter((p) => p.role === role);
        const sum = group.reduce((total, p) => total + (playerRatings.get(p.id)?.overall ?? 0), 0);
        return <div key={role} title={roleNames[role]}>
          <span>{role} · {group.length}</span>
          {!blind && <b>{group.length ? Math.round(sum / group.length) : "—"}</b>}
        </div>;
      })}
    </div>
    {!blind && <p>Role averages · Captain counts 1.5× in XI strength</p>}
  </div>;
}

const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const pool = [...playersById.values()].map((player) => ({
  player, text: normalize(`${player.name} ${player.club} ${player.year}`),
}));

export function PlayerSearch({slots, onChoose}: {
  slots: (Player | undefined)[]; onChoose: (player: Player) => void;
}) {
  const [query, setQuery] = useState("");
  const result = useMemo(() => {
    const terms = query.split(/\s+/).map(normalize).filter(Boolean);
    if (terms.join("").length < 2) return null;
    const matches = pool.filter(({text}) => terms.every((term) => text.includes(term))).map(({player}) => player);
    const rows = matches.sort((a, b) => (playerRatings.get(b.id)?.overall ?? -1) - (playerRatings.get(a.id)?.overall ?? -1)
      || b.year - a.year).slice(0, 30);
    return {rows, issues: draftAvailability(slots, rows).issues, total: matches.length};
  }, [slots, query]);

  return <div className="player-search">
    <label className="search-field"><Search size={16} /><input aria-label="Search all IPL players" type="search"
      placeholder="Search players, e.g. Kohli 2016" value={query} onChange={(event) => setQuery(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }} /></label>
    {result && <div className="player-hits">
      <p role="status">{!result.total ? "No matching players" : result.total > result.rows.length
        ? `Top ${result.rows.length} of ${result.total} results. Refine the name or add a team code.`
        : `${result.total} player-season ${result.total === 1 ? "match" : "matches"}`}</p>
      {result.rows.map((player) => {
        const issue = result.issues.get(player.id);
        return <button key={player.id} disabled={Boolean(issue)} onClick={() => {
          setQuery("");
          onChoose(player);
        }}><span>{player.name} · {player.club} {player.year}<small>{issue ?? roleNames[player.role]}</small></span>
          <strong>{playerRatings.get(player.id)?.overall ?? "—"}</strong></button>;
      })}
    </div>}
  </div>;
}

export function DraftSummary({players, lineup, blind}: {players: Player[]; lineup: Lineup; blind: boolean}) {
  return <table className="draft-summary" aria-label="Drafted players">
    <thead><tr><th scope="col">Player</th><th scope="col">Season</th><th scope="col">Role</th>
      {!blind && <><th scope="col">Form</th><th scope="col">Impact</th><th scope="col">Rating</th></>}
    </tr></thead>
    <tbody>{players.map((player, index) => {
      const rating = playerRatings.get(player.id);
      return <tr key={player.id}>
        <th scope="row"><span>{index + 1}</span> {player.name}
          {player.id === lineup.captain && <b className="captain-tag">C</b>}
          {player.id === lineup.keeper && <b className="captain-tag">WK</b>}
        </th>
        <td>{player.club} {player.year}</td><td>{player.role}</td>
        {!blind && <><td>{rating?.performance}</td><td>{rating?.impact}</td>
          <td className="rating-cell">{rating?.overall}</td></>}
      </tr>;
    })}</tbody>
  </table>;
}
