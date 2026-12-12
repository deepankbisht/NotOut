import Link from "next/link";
import {ChevronRight} from "lucide-react";
import {
  archiveDate, archiveMatchHref, archiveMatchLabel, archiveResult, archiveTeams,
  type ArchiveMatch,
} from "../lib/ipl-history";

export function ArchiveMatches({year, matches}: {year: number; matches: ArchiveMatch[]}) {
  return <ul className="panel archive-matches">
    {matches.map((match) => <li key={match.id}>
      <Link className="archive-match-row" href={archiveMatchHref(year, match)}>
        <span className="archive-match-date">
          <b>{archiveMatchLabel(match)}</b><time dateTime={match.date}>{archiveDate(match.date)}</time>
        </span>
        <span className="archive-match-teams">
          {match.teams.map((id) => {
            const score = match.scores.find((entry) => entry.team === id);
            return <span key={id}>
              <strong>{archiveTeams.get(id)?.short}</strong>
              {score && <span>{score.runs}/{score.wickets}</span>}
            </span>;
          })}
        </span>
        <span className="archive-match-outcome"><b>{archiveResult(match)}</b><span>{match.venue}</span></span>
        <ChevronRight size={16} aria-hidden />
      </Link>
    </li>)}
  </ul>;
}
