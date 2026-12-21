import {useMemo, useState} from "react";
import {Search} from "lucide-react";
import {canBowl, draftAvailability, freeSlotMatches, playersById, playsAt, roles, roleNames, squadsById, type Formation, type Lineup, type Player} from "../lib/draft";
import {lineupRating, playerRatings, seasonRatingDetails} from "../lib/ratings";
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
          <span>{role} · {group.length}{lineup.formation && "/" + lineup.formation[role]}</span>
          {!blind && <b>{group.length ? Math.round(sum / group.length) : "—"}</b>}
        </div>;
      })}
    </div>
    {!blind && <p>Role averages · Captain counts 1.5× in XI strength</p>}
  </div>;
}

const normalize = (name: string) => name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
const pool = [...playersById.values()].map((player) => ({
  player, text: normalize(`${player.name} ${player.club} ${player.year} ${squadsById.get(player.squad)?.club}`),
})).sort(({player: a}, {player: b}) => (b.rating?.overall ?? -1) - (a.rating?.overall ?? -1) || b.year - a.year);

export function PlayerSearch({slots, position, onChoose, formation}: {
  formation?: Formation; slots: (Player | undefined)[]; position: number; onChoose: (player: Player) => void;
}) {
  const [query, setQuery] = useState("");
  const [suggest, setSuggest] = useState(false);
  const result = useMemo(() => {
    const terms = query.split(/\s+/).map(normalize).filter(Boolean);
    const suggestions = suggest && position && !query;
    if (!suggestions && terms.join("").length < 2) return null;
    const matches = pool.filter(({player, text}) => (!position || playsAt(player, position))
      && terms.every((term) => text.includes(term))).map(({player}) => player);
    if (!position) {
      const rows = matches.slice(0, 30);
      return {rows, issues: draftAvailability(slots, rows, undefined, formation).issues, total: matches.length};
    }
    const fits = freeSlotMatches(slots, matches, position, formation, Boolean(suggestions));
    return {rows: fits.slice(0, 30), issues: new Map<string, string | null>(), total: fits.length};
  }, [slots, query, position, suggest, formation]);

  return <div className="player-search">
    <label className="search-field"><Search size={16} /><input aria-label="Search all IPL players" type="search"
      placeholder={position ? `Search for No. ${position}` : "Search, e.g. Kohli 2016"}
      value={query} onChange={(event) => { setQuery(event.target.value); setSuggest(false); }}
      onKeyDown={(event) => { if (event.key === "Escape") { setQuery(""); setSuggest(false); } }} /></label>
    {!!position && !query && <button type="button" className="quiet" aria-expanded={suggest} onClick={() => setSuggest(!suggest)}>
      {suggest ? "Hide suggestions" : `Suggest players for No. ${position} across all squads`}
    </button>}
    {result && <div className="player-hits">
      <p role="status">{!result.total ? "No matching players" : suggest ? `Top fits for No. ${position} · Best eligible season per player` : result.total > result.rows.length
        ? `Top ${result.rows.length} results. Refine the name or add a team code.`
        : `${result.total} player-season ${result.total === 1 ? "match" : "matches"}`}</p>
      {result.rows.map((player) => {
        const issue = result.issues.get(player.id);
        return <button key={player.id} disabled={Boolean(issue)} onClick={() => {
          setQuery("");
          setSuggest(false);
          onChoose(player);
        }}><span>{player.name} · {player.club} {player.year}<small>{issue ?? [
          roleNames[player.role], canBowl(player) && "Bowling option", player.overseas && "Overseas",
        ].filter(Boolean).join(" · ")}</small></span>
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
          <td className="rating-cell" title={rating && seasonRatingDetails(rating)}>{rating?.overall}</td></>}
      </tr>;
    })}</tbody>
  </table>;
}
