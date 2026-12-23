import Link from "next/link";
import {ArrowRight} from "lucide-react";
import {homeTitle} from "../lib/brand";
import {archiveSeasons, archiveTeams} from "../lib/ipl-history";
import {eliteOpponentStrength, leagueMatches, qualifyingWins} from "../lib/rules";
import {pageMetadata} from "../lib/site-metadata";
import {GameModes} from "./game-modes";
import {Rankings} from "./rankings/board";
import {WifiInvite} from "./share";
import {SeasonTile} from "./season-tile";

export function generateMetadata() {
  return pageMetadata("/", homeTitle, "Build an IPL XI from 2008–2026, appoint a captain and play a simulated season. Try the Daily Draft or challenge a friend.");
}

export default function Page() {
  const featured = archiveSeasons.slice(0, 3);
  return <main className="shell home">
    <GameModes seasons={archiveSeasons.length} squads={archiveTeams.size} />
    <div className="home-notes">
      <ul aria-label="Tournament rules">
        <li>{leagueMatches} league matches</li>
        <li>{qualifyingWins} wins to qualify</li>
        <li>{eliteOpponentStrength}+ playoff opponents</li>
      </ul>
      <WifiInvite />
    </div>
    <div className="home-dashboard">
      <Rankings compact />
      <section className="archive-preview" aria-labelledby="home-archive">
        <div className="section-heading"><h2 id="home-archive">IPL archive</h2>
          <Link className="quiet" href="/squads">All {archiveSeasons.length} seasons <ArrowRight size={16} /></Link>
        </div>
        <div className="squad-tiles season-tiles">
          {featured.map(season => <SeasonTile key={season.year} season={season} />)}
        </div>
      </section>
    </div>
  </main>;
}
