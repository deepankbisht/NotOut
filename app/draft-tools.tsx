import {roleNames, roles, type Lineup, type Player} from "../lib/draft";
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
