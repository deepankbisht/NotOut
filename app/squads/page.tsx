import {pageMetadata} from "../../lib/site-metadata";
import {redirect} from "next/navigation";
import {archiveByYear, archiveMatchCount, archiveSeasons} from "../../lib/ipl-history";
import {SeasonTile} from "../season-tile";

export function generateMetadata() {
  return pageMetadata("/squads", "IPL archive 2008–2026", "Explore IPL squads, team records, season leaders and historical match scorecards from 2008 through 2026.");
}

export default async function ArchivePage({searchParams}: {searchParams: Promise<{season?: string}>}) {
  const {season} = await searchParams;
  if (season && archiveByYear.has(season)) redirect(`/seasons/${season}`);

  return <main className="shell content-page">
    <header className="section-heading archive-cover">
      <div><p className="eyebrow">2008–2026</p><h1>IPL archive</h1>
        <p>{archiveSeasons.length} seasons · {archiveMatchCount.toLocaleString("en-IN")} recorded matches</p></div>
    </header>
    <div className="squad-tiles season-tiles">
      {archiveSeasons.map(season => <SeasonTile key={season.year} season={season} />)}
    </div>
    <p className="archive-note">Match records and player figures are drawn from <a href="https://cricsheet.org/downloads/">Cricsheet</a>.</p>
  </main>;
}
