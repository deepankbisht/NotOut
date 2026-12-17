import Link from "next/link";
import {redirect} from "next/navigation";
import {ChevronRight} from "lucide-react";
import {archiveByYear, archiveMatchCount, archiveSeasons, archiveTeams} from "../../lib/ipl-history";

export const metadata = {title: "IPL archive 2008–2026"};

export default async function ArchivePage({searchParams}: {searchParams: Promise<{season?: string}>}) {
  const {season} = await searchParams;
  if (season && archiveByYear.has(season)) redirect(`/seasons/${season}`);

  return <main className="shell content-page">
    <header className="section-heading">
      <div><p className="eyebrow">2008–2026</p><h1>IPL archive</h1>
        <p>{archiveSeasons.length} seasons · {archiveMatchCount.toLocaleString("en-IN")} recorded matches</p></div>
    </header>
    <div className="squad-tiles season-tiles">
      {archiveSeasons.map((entry) => <Link key={entry.year} href={`/seasons/${entry.year}`} className="squad-tile">
        <b>{entry.year}</b>
        <div><strong>{archiveTeams.get(entry.champion)?.name}</strong>
          <span>Champions · {entry.teams.length} teams · {entry.matches.length} matches</span></div>
        <ChevronRight size={17} />
      </Link>)}
    </div>
    <p className="archive-note">Match records and player figures are drawn from <a href="https://cricsheet.org/downloads/">Cricsheet</a>.</p>
  </main>;
}
