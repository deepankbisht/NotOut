import Link from "next/link";
import {notFound} from "next/navigation";
import {roleNames, squads, squadsById} from "../../../lib/draft";
import {playerRatings} from "../../../lib/ratings";
import {playerScale} from "../../../lib/rules";

export function generateStaticParams() {
  return squads.map(({id}) => ({id}));
}

export default async function SquadPage({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const squad = squadsById.get(id);
  if (!squad) notFound();
  return <main className="shell content-page">
    <Link className="quiet" href="/squads">IPL squad archive</Link>
    <header className="section-heading">
      <div><p className="eyebrow">{squad.year} IPL SEASON</p><h1>{squad.club}</h1></div>
      <Link className="primary" href={`/free?squad=${squad.id}`}>Draft from this squad</Link>
    </header>
    <div className="panel table-scroll archive-table">
      <table className="performance-table">
        <thead><tr><th>Player</th><th>Role</th><th>Matches</th><th>Runs</th><th>Wickets</th><th>Rating /{playerScale}</th><th>Credits</th></tr></thead>
        <tbody>{squad.players.map((p) => <tr key={p.id}><th>{p.name}{p.overseas ? " · Overseas" : ""}</th>
          <td>{roleNames[p.role]}</td><td>{p.matches}</td><td>{p.runs}</td><td>{p.wickets}</td>
          <td className="rating-cell">{playerRatings.get(p.id)?.overall}</td><td>{p.cost}</td></tr>)}</tbody>
      </table>
    </div>
  </main>;
}
