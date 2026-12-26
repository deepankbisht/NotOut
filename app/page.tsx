import Link from "next/link";
import {ArrowRight, ArrowUpRight} from "lucide-react";
import {homeTitle} from "../lib/brand";
import {archiveSeasons, archiveTeams} from "../lib/ipl-history";
import {eliteOpponentStrength, leagueMatches, qualifyingWins} from "../lib/rules";
import {pageMetadata} from "../lib/site-metadata";
import {GameModes} from "./game-modes";
import {Rankings} from "./rankings/board";
import {WifiInvite} from "./share";
import {DraftJourney} from "./draft-journey";
import {SeasonTile} from "./season-tile";

export function generateMetadata() {
  return pageMetadata("/", homeTitle, "Build an IPL XI from 2008–2026, appoint a captain and play a simulated season. Try the Daily Draft or challenge a friend.");
}

export default function Page() {
  const featured = archiveSeasons.slice(0, 3);
  return <main className="home">
    <GameModes seasons={archiveSeasons.length} squads={archiveTeams.size} />
    <DraftJourney />
    <section data-home-reveal className="home-notes home-width" aria-labelledby="season-challenge">
      <div className="challenge-intro"><h2 id="season-challenge">Pick eleven.<br />Earn the final.</h2></div>
      <ul aria-label="Tournament rules">
        <li><strong>{leagueMatches}</strong><span>League matches</span></li>
        <li><strong>{qualifyingWins}</strong><span>Wins to qualify</span></li>
        <li><strong>{eliteOpponentStrength}<small>+</small></strong><span>Playoff opponent strength</span></li>
      </ul>
      <Link href="/how-to-play" className="quiet">How it works <ArrowUpRight size={17} aria-hidden="true" /></Link>
    </section>
    <div className="home-dashboard home-width">
      <section data-home-reveal className="home-rankings" aria-labelledby="competition-heading">
        <p className="section-index">02 / THE COMPETITION</p>
        <h2 id="competition-heading">An XI worth<br />putting your name on.</h2>
        <Rankings compact />
      </section>
      <section data-home-reveal className="archive-preview" aria-labelledby="home-archive">
        <p className="section-index">03 / THE ARCHIVE</p>
        <h2 id="home-archive">The seasons.<br />The stories. The squads.</h2>
        <div className="archive-photo"><img src="/images/cricket-stadium-1.jpg" alt="The cricket ground at Dharamshala beneath the mountains" width="600" height="800" loading="lazy" /><span>THE GAME GOES ON.</span></div>
        <div className="section-heading"><h3>IPL archive</h3>
          <Link className="quiet" href="/squads">All {archiveSeasons.length} seasons <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="squad-tiles season-tiles">
          {featured.map(season => <SeasonTile key={season.year} season={season} />)}
        </div>
      </section>
    </div>
    <section data-home-reveal className="home-close home-width" aria-labelledby="home-close-title"><div><h2 id="home-close-title">Your favourites.<br />Your batting order.<br /><span>Your XI.</span></h2></div>
      <div><Link className="hero-start" href="/free">Start a Free Draft <ArrowUpRight size={20} aria-hidden="true" /></Link><WifiInvite /></div>
    </section>
  </main>;
}
