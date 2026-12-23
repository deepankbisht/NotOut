import Link from "next/link";
import type {CSSProperties} from "react";
import {Swords} from "lucide-react";
import {brandName} from "../lib/brand";
import {clubColors, playersById, seasonXI} from "../lib/draft";
import {challengeLink, freeDraftLink} from "../lib/lineup-link";
import {lineupRating} from "../lib/ratings";
import {teamScale} from "../lib/rules";

export function SeasonTeam({year}: {year: number}) {
  const xi = seasonXI(year);
  if (!xi) return null;
  return <section id="season-xi" className="archive-section panel season-xi" aria-label={year + " Season XI"}>
    <header>
      <div><span className="eyebrow">{brandName} selection</span><h2>IPL {year} Season XI</h2></div>
      <div className="season-strength"><b>{(teamScale * lineupRating(xi)).toFixed(1)}</b>XI strength</div>
    </header>
    <ol>{xi.ids.map((id, index) => {
      const player = playersById.get(id)!;
      return <li key={id} style={{"--club": clubColors[player.club]} as CSSProperties}>
        <span className="season-number">{index + 1}</span>
        <Link href={`/squads/${player.squad}`} className="season-player">
          <strong>{player.name}{id === xi.captain && " (C)"}{id === xi.keeper && " (WK)"}</strong>
          <small>{player.club} · {player.role}{player.overseas && " · Overseas"}</small>
        </Link>
        <b className="season-rating" aria-label={"Rating " + player.rating?.overall}>{player.rating?.overall}</b>
      </li>;
    })}</ol>
    <p>Quick fill picks from {year} alone, filling the most restricted positions first. You can face this XI with any other season or build your own.</p>
    <div className="season-team-actions">
      <Link href={challengeLink(xi)} prefetch={false} className="primary"><Swords size={17} /> Face the {year} XI</Link>
      <Link href={freeDraftLink(xi)} prefetch={false} className="outline">Draft with this XI</Link>
    </div>
  </section>;
}
