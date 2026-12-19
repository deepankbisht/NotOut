import Link from "next/link";
import {CalendarDays, ChevronRight, Dices, ListOrdered, Swords, Trophy} from "lucide-react";
import {archiveSeasons, archiveTeams} from "../lib/ipl-history";
import {eliteOpponentStrength, leagueMatches, qualifyingWins} from "../lib/rules";
import {BrandLogo} from "./brand-logo";
import {Rankings} from "./rankings/board";
import {WifiInvite} from "./share";

export default function Page() {
  const featured = archiveSeasons.slice(0, 3);
  return <main className="shell home">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="home-copy">
        <p className="eyebrow">IPL draft simulator · 2008–2026</p>
        <h1 id="home-title">Build your IPL XI</h1>
        <p>Pick players from {archiveSeasons.length} IPL seasons. Set your batting order, name a captain and play for the trophy.</p>
        <div className="hero-actions">
          <Link className="primary" href="/play"><Dices size={18} /> Play solo</Link>
          <Link className="outline" href="/daily"><CalendarDays size={17} /> Daily draft</Link>
        </div>
        <dl className="season-facts">
          <div><dt>League matches</dt><dd>{leagueMatches}</dd></div>
          <div><dt>Wins to qualify</dt><dd>{qualifyingWins}</dd></div>
          <div><dt>Playoff opponent rating</dt><dd>{eliteOpponentStrength}+</dd></div>
        </dl>
      </div>
      <div className="home-brand" role="img" aria-label="100xCricket logo">
        <span className="boundary-ring" aria-hidden />
        <span className="wordmark"><BrandLogo /></span>
      </div>
    </section>

    <div className="home-dashboard">
      <section className="panel home-play" aria-labelledby="play-modes">
        <div className="section-heading"><h2 id="play-modes">Play</h2><WifiInvite /></div>
        <Link className="home-list-row" href="/play"><Dices size={20} />
          <div><strong>Solo Draft</strong><span>Roll a squad with ratings visible or take on Blind draft.</span></div><ChevronRight size={16} /></Link>
        <Link className="home-list-row" href="/daily"><CalendarDays size={20} />
          <div><strong>Daily Draft</strong><span>One ranked run per day, with a shared draw and schedule.</span></div><ChevronRight size={16} /></Link>
        <Link className="home-list-row" href="/free"><ListOrdered size={20} />
          <div><strong>Free Draft</strong><span>Pick from {archiveTeams.size} squads or search for a player by season.</span></div><ChevronRight size={16} /></Link>
        <Link className="home-list-row" href="/free?invite=1"><Swords size={20} />
          <div><strong>Challenge a friend</strong><span>Send your XI to a friend for a one-match T20 showdown.</span></div><ChevronRight size={16} /></Link>
        <Link className="home-list-row" href="/rankings"><Trophy size={20} />
          <div><strong>Rankings</strong><span>Daily and all-time standings.</span></div><ChevronRight size={16} /></Link>
      </section>

      <Rankings compact />
    </div>
    <section className="panel archive-preview" aria-labelledby="home-archive">
        <div className="section-heading"><h2 id="home-archive">IPL archive</h2><Link className="quiet" href="/squads">2008–2026 <ChevronRight size={15} /></Link></div>
        {featured.map((season) => <Link key={season.year} href={`/seasons/${season.year}`} className="home-list-row">
          <b className="home-season-year">{season.year}</b>
          <div><strong>{archiveTeams.get(season.champion)?.name}</strong><span>Champions · {season.matches.length} matches · Play the Season XI</span></div>
          <ChevronRight size={16} />
        </Link>)}
    </section>
  </main>;
}
