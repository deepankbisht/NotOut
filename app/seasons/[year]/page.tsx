import Link from "next/link";
import {notFound} from "next/navigation";
import {ArrowLeft, ChevronRight, Trophy} from "lucide-react";
import {SeasonTeam} from "../../season-team";
import {ArchiveMatches} from "../../archive-matches";
import {archiveByYear, archiveMatchHref, archiveResult, archiveTeams} from "../../../lib/ipl-history";
import {pageMetadata} from "../../../lib/site-metadata";

export async function generateMetadata({params}: {params: Promise<{year: string}>}) {
  const {year} = await params;
  if (archiveByYear.has(year)) return pageMetadata(`/seasons/${year}`, `IPL ${year} squads and results`,
    `Browse the IPL ${year} champions, league records, top performers, match scorecards and Season XI.`);
}

export default async function SeasonPage({params}: {params: Promise<{year: string}>}) {
  const {year} = await params;
  const season = archiveByYear.get(year);
  if (!season) notFound();
  const final = season.matches.find(({id}) => id === season.final)!;
  const champion = archiveTeams.get(season.champion)!;
  const runnerUp = archiveTeams.get(season.runnerUp)!;

  return <main className="shell content-page archive-page">
    <Link className="quiet" href="/squads"><ArrowLeft size={15} /> All seasons</Link>
    <header className="section-heading">
      <div><h1>IPL {year}</h1><p>{season.teams.length} teams · {season.matches.length} recorded matches</p></div>
    </header>
    <div className="archive-final panel">
      <div><Trophy size={23} aria-hidden />
        <div><span className="eyebrow">Champions</span><Link href={`/squads/${champion.id}`}>{champion.name}</Link></div>
      </div>
      <div className="archive-runner-up"><span className="eyebrow">Runner-up</span>
        <Link href={`/squads/${runnerUp.id}`}>{runnerUp.name}</Link></div>
      <Link className="outline" href={archiveMatchHref(season.year, final)}>Final scorecard <ChevronRight size={15} /></Link>
    </div>
    <nav className="archive-jumps segments" aria-label="Season sections">
      <a href="#season-xi">Season XI</a><a href="#teams">Teams</a><a href="#leaders">Leaders</a><a href="#matches">Matches</a>
    </nav>

    <section id="teams" className="archive-section">
      <div className="section-heading"><div><h2>Teams and league records</h2><p>Based on league matches in the archive.</p></div></div>
      <div className="panel table-scroll">
        <table className="performance-table archive-record">
          <thead><tr><th scope="col">Team</th>
            {[["Played", "P"], ["Won", "W"], ["Lost", "L"], ["Tied", "T"], ["No result", "NR"]].map(([label, short]) =>
              <th key={short} scope="col" aria-label={label}><span>{label}</span><abbr title={label}>{short}</abbr></th>)}
          </tr></thead>
          <tbody>{season.teams.map((team) => <tr key={team.id}>
            <th scope="row"><Link href={`/squads/${team.id}`}>{team.name}</Link></th>
            <td>{team.played}</td><td>{team.won}</td><td>{team.lost}</td><td>{team.tied}</td><td>{team.noResult}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>

    <section id="leaders" className="archive-section">
      <div className="section-heading"><h2>Season leaders</h2></div>
      <div className="archive-columns">
        {([{heading: "Most runs", stat: "runs", leaders: season.battingLeaders},
          {heading: "Most wickets", stat: "wickets", leaders: season.bowlingLeaders}] as const).map(({heading, stat, leaders}) =>
          <section key={stat} aria-label={heading} className="panel archive-leaders">
            <h3>{heading}</h3>
            <ol>{leaders.map((player) => <li key={player.name}>
              <span><strong>{player.name}</strong> <small>{player.teams.map((id) => archiveTeams.get(id)?.short).join(" / ")}</small></span>
              <b>{player[stat]}</b>
            </li>)}</ol>
          </section>)}
      </div>
    </section>

    <SeasonTeam year={season.year} />

    <section id="matches" className="archive-section">
      <div className="section-heading"><div><h2>Matches</h2><p>{archiveResult(final)} in the final.</p></div></div>
      <ArchiveMatches year={season.year} matches={[...season.matches].reverse()} />
    </section>
  </main>;
}
