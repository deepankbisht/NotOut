import {
  archiveByYear, archiveDate, archiveMatchHref, archiveMatchLabel, archiveResult,
  type ArchiveMatch,
} from "../lib/ipl-history";
import {MatchBrowser} from "./match-browser";

export function ArchiveMatches({year, matches, squad}: {year: number; matches: ArchiveMatch[]; squad?: string}) {
  const teams = archiveByYear.get(String(year))!.teams.map(({id, name, short}) => ({id, name, short}));
  const rows = matches.map((match) => ({
    href: archiveMatchHref(year, match), label: archiveMatchLabel(match), date: match.date, day: archiveDate(match.date),
    result: archiveResult(match), venue: match.venue, playoffs: Boolean(match.stage),
    teams: match.teams.map((id) => {
      const score = match.scores.find((entry) => entry.team === id);
      return {id, score: score ? `${score.runs}/${score.wickets}` : undefined};
    }),
  }));
  return <MatchBrowser teams={teams} rows={rows} squad={squad} />;
}
