import Link from "next/link";
import type {CSSProperties} from "react";
import {clubColors, squads} from "../../lib/draft";

export default async function SquadsPage({searchParams}: {searchParams: Promise<{season?: string}>}) {
  const {season} = await searchParams;
  const seasons = [...new Set(squads.map((squad) => squad.year))].sort((a, b) => b - a);
  const wanted = seasons.includes(Number(season)) ? Number(season) : null;
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>IPL squad archive</h1><p>Browse historical franchise rosters and their season stats.</p></div></header>
    <nav className="archive-filter segments" aria-label="Filter by season">
      <Link href="/squads" aria-current={wanted === null ? "page" : undefined}>All seasons</Link>
      {seasons.map((year) => <Link key={year} href={`/squads?season=${year}`} aria-current={year === wanted ? "page" : undefined}>{year}</Link>)}
    </nav>
    <div className="squad-tiles">{squads.filter((squad) => wanted === null || squad.year === wanted).map((squad) =>
      <Link key={squad.id} href={`/squads/${squad.id}`} className="squad-tile" style={{"--club": clubColors[squad.short]} as CSSProperties}>
        <span className="tile-code">{squad.short}</span><div><strong>{squad.club}</strong><span>{squad.year} · {squad.players.length} players</span></div>
      </Link>
    )}</div>
  </main>;
}
