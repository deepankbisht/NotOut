import Link from "next/link";
import {CalendarDays, Dices, Layers3, Trophy} from "lucide-react";
import {clubColors, squads} from "../lib/draft";
import {leagueMatches} from "../lib/rules";
import type {CSSProperties} from "react";

export default function Page() {
  const featured = [squads.find((s) => s.id === "mi-2020")!, squads.find((s) => s.id === "csk-2018")!, squads.find((s) => s.id === "srh-2019")!];
  return <main className="shell home">
    <section className="arena-hero">
      <div className="arena-hero-copy">
        <p className="eyebrow"><span /> IPL DRAFT CHALLENGE</p>
        <h1>Build your XI.<br/><em>Win the final.</em></h1>
        <p>Roll a franchise and season, draft one player, and take your all-era XI through an IPL campaign.</p>
        <div className="hero-actions">
          <Link className="primary" href="/play"><Dices size={19} /> Play solo</Link>
          <Link className="outline" href="/daily"><CalendarDays size={18} /> Daily draft</Link>
        </div>
      </div>
      <div className="hero-season"><Trophy size={19} /><div><strong>Road to the final</strong><span>{leagueMatches} league matches · Semifinal · Final</span></div></div>
    </section>
    <div className="home-modes">
      <Link href="/daily" className="mode-card"><CalendarDays size={21} /><div><h2>Daily draft</h2><p>Same rolls for everyone. One ranked XI each day.</p></div></Link>
      <Link href="/free" className="mode-card"><Layers3 size={21} /><div><h2>Free draft</h2><p>Browse every squad and build your XI without rolls.</p></div></Link>
      <Link href="/rankings" className="mode-card"><Trophy size={21} /><div><h2>Rankings</h2><p>See today’s table and the strongest XIs of all time.</p></div></Link>
    </div>
    <section className="archive-preview">
      <div className="section-heading"><div><h2>Explore the IPL archive</h2><p>Real players, real seasons. Every card keeps its original season stats.</p></div><Link className="outline" href="/squads">All squads</Link></div>
      <div className="squad-tiles">{featured.map((squad) => <Link key={squad.id} href={`/squads/${squad.id}`} className="squad-tile" style={{"--club": clubColors[squad.short]} as CSSProperties}>
        <span className="tile-code">{squad.short}</span><div><strong>{squad.club}</strong><span>{squad.year} IPL season</span></div>
      </Link>)}</div>
    </section>
  </main>;
}
