import type {CSSProperties} from "react";
import Link from "next/link";
import {ChevronRight} from "lucide-react";
import {archiveTeams, type ArchiveSeason} from "../lib/ipl-history";
import {clubColors} from "../lib/draft";

export function SeasonTile({season}: {season: ArchiveSeason}) {
  const champion = archiveTeams.get(season.champion)!;
  const color = clubColors[champion.short as keyof typeof clubColors];
  return <Link href={`/seasons/${season.year}`} className="squad-tile" style={{"--club": color} as CSSProperties}>
    <b>{season.year}</b>
    <div><strong>{champion.name}</strong>
      <span>Champions · {season.teams.length} teams · {season.matches.length} matches</span></div>
    <ChevronRight size={17} />
  </Link>;
}
