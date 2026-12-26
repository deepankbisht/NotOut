import Link from "next/link";
import {notFound} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {ArchiveMatches} from "../../archive-matches";
import {roleNames, squadsById} from "../../../lib/draft";
import {archiveByYear, archiveTeams, getSeasonPlayers} from "../../../lib/ipl-history";
import {playerRatings, seasonRatingDetails} from "../../../lib/ratings";
import {pageMetadata} from "../../../lib/site-metadata";

export async function generateMetadata({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const team = archiveTeams.get(id);
  if (team) return pageMetadata(`/squads/${id}`, `${team.name} ${id.slice(-4)} squad and ratings`,
    `See the ${team.name} squad, player statistics, ratings and results for IPL ${id.slice(-4)}.`);
}

export default async function SquadPage({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const team = archiveTeams.get(id);
  if (!team) notFound();
  const year = id.slice(-4);
  const season = archiveByYear.get(year)!;
  const roster = getSeasonPlayers(team);
  const draftPlayers = new Map(squadsById.get(id)?.players.map((player) => [player.person, player]));
  const matches = season.matches.filter((match) => match.teams.includes(id)).reverse();

  return <main className="shell content-page archive-page">
    <Link className="quiet" href={`/seasons/${year}`}><ArrowLeft size={15} /> IPL {year}</Link>
    <header className="section-heading">
      <div><h1>{team.name}</h1><p>{year} IPL · {matches.length} recorded matches</p></div>
      <Link className="primary" href={`/free?squad=${id}`}>Draft from this squad</Link>
    </header>
    <dl className="archive-facts panel">
      <div><dt>League games</dt><dd>{team.played}</dd></div>
      <div><dt>Wins</dt><dd>{team.won}</dd></div>
      <div><dt>Losses</dt><dd>{team.lost}</dd></div>
      <div><dt>Season finish</dt><dd>{season.champion === id ? "Champions" : season.runnerUp === id ? "Runner-up"
        : matches.some((match) => match.stage) ? "Playoffs" : "League stage"}</dd></div>
    </dl>

    <section className="archive-section">
      <div className="section-heading"><div><h2 id="squad-heading">Season squad</h2>
        <p>{team.players} players across the published squad list and match records.</p></div></div>
      <div className="panel table-scroll archive-table" role="region" aria-labelledby="squad-heading" tabIndex={0}>
        <table className="performance-table">
          <thead><tr><th scope="col">Player</th><th scope="col">Role</th>
            <th scope="col">Mat</th><th scope="col">Runs</th><th scope="col">High</th><th scope="col"><abbr title="Batting strike rate">SR</abbr></th>
            <th scope="col">4s</th><th scope="col">6s</th><th scope="col">Wkts</th><th scope="col"><abbr title="Bowling economy">Econ</abbr></th>
            <th scope="col">Catches</th><th scope="col">Stumpings</th>
            <th scope="col">Rating</th>
          </tr></thead>
          <tbody>{roster.map((player) => {
            const draftPlayer = draftPlayers.get(player.person);
            const rating = draftPlayer && playerRatings.get(draftPlayer.id);
            return <tr key={player.person}><th scope="row">{draftPlayer?.name ?? player.name}</th>
              <td>{draftPlayer ? roleNames[draftPlayer.role] : "—"}{draftPlayer?.overseas && " · Overseas"}</td>
              <td>{player.matches}</td><td>{player.runs}</td><td>{player.highest}</td>
              <td>{player.balls ? (100 * player.runs / player.balls).toFixed(2) : "—"}</td>
              <td>{player.fours}</td><td>{player.sixes}</td><td>{player.wickets}</td>
              <td>{player.delivered ? (6 * player.conceded / player.delivered).toFixed(2) : "—"}</td>
              <td>{player.catches}</td><td>{player.stumpings}</td>
              <td className="rating-cell" title={rating && seasonRatingDetails(rating)}>{rating?.overall ?? "—"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>

    <section id="matches" className="archive-section">
      <div className="section-heading"><h2>Matches</h2></div>
      <ArchiveMatches year={season.year} matches={matches} squad={id} />
    </section>
  </main>;
}
