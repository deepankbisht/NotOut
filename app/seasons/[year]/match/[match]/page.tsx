import Link from "next/link";
import {notFound} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {pageMetadata} from "../../../../../lib/site-metadata";
import {
  archiveByYear, archiveDate, archiveMatchLabel, archiveResult, archiveTeams, getScorecard, oversText,
  type Dismissal, type InningsCard,
} from "../../../../../lib/ipl-history";

export async function generateMetadata({params}: {params: Promise<{year: string; match: string}>}) {
  const {year, match: id} = await params;
  const match = archiveByYear.get(year)?.matches.find((entry) => entry.id === id);
  if (match) {
    const teams = match.teams.map((team) => archiveTeams.get(team)?.short).join(" v ");
    return pageMetadata(`/seasons/${year}/match/${id}`, `${teams} · IPL ${year} ${archiveMatchLabel(match)} scorecard`,
      `${teams}, ${archiveDate(match.date)}. ${archiveResult(match)}. See the batting, bowling and over-by-over scores.`);
  }
}

export default async function MatchPage({params}: {params: Promise<{year: string; match: string}>}) {
  const {year, match: id} = await params;
  const season = archiveByYear.get(year);
  const match = season?.matches.find((entry) => entry.id === id);
  if (!season || !match) notFound();
  const scorecard = getScorecard(season.year, match);
  const teams = match.teams.map((team) => archiveTeams.get(team)!);

  return <main className="shell content-page archive-page">
    <Link className="quiet" href={`/seasons/${year}#matches`}><ArrowLeft size={15} /> IPL {year} matches</Link>
    <header className="section-heading">
      <div><p className="eyebrow">{archiveMatchLabel(match)} · <time dateTime={match.date}>{archiveDate(match.date)}</time></p>
        <h1>{teams[0].short} vs {teams[1].short}</h1>
        <p>{match.venue ?? scorecard.city}</p></div>
    </header>

    <section className="panel archive-score-summary" aria-label="Match summary">
      <div className="archive-columns">
        {teams.map((team) => {
          const score = match.scores.find((entry) => entry.team === team.id);
          return <div className="archive-team-score" key={team.id}>
            <Link href={`/squads/${team.id}`}>{team.name}</Link>
            <strong>{score ? <>{score.runs}/{score.wickets} <small>({oversText(score.balls, scorecard.ballsPerOver)} ov)</small></> : "—"}</strong>
          </div>;
        })}
      </div>
      <p className="archive-result">{archiveResult(match)}</p>
      <dl className="archive-facts">
        <div><dt>Toss</dt><dd>{archiveTeams.get(scorecard.toss.winner)?.short} chose to {scorecard.toss.decision}</dd></div>
        {scorecard.playerOfMatch.length > 0 && <div><dt>Player of the match</dt><dd>{scorecard.playerOfMatch.join(", ")}</dd></div>}
      </dl>
    </section>

    {scorecard.innings.map((innings, index) => <Innings key={index} innings={innings} ballsPerOver={scorecard.ballsPerOver}
      label={innings.score.superOver ? `Super Over ${Math.floor(scorecard.innings.slice(0, index).filter((entry) => entry.score.superOver).length / 2) + 1}` : undefined}
      revisedTarget={Boolean(match.method)} />)}

    <details className="panel archive-details archive-section">
      <summary>Match lineups</summary>
      <div className="archive-columns">
        {teams.map((team) => <section key={team.id}>
          <h3>{team.name}</h3><ul>{scorecard.lineups[team.id]?.map((player) => <li key={player}>{player}</li>)}</ul>
        </section>)}
      </div>
    </details>
  </main>;
}

const extrasLabels = {byes: "b", legbyes: "lb", noballs: "nb", wides: "w", penalty: "pen"};

function dismissalText(dismissal?: Dismissal) {
  if (!dismissal) return "not out";
  const {kind, bowler, fielders} = dismissal;
  const fieldedBy = fielders.join(" / ");
  switch (kind) {
    case "bowled": return `b ${bowler}`;
    case "caught": return fieldedBy ? `c ${fieldedBy} b ${bowler}` : `caught b ${bowler}`;
    case "caught and bowled": return `c & b ${bowler}`;
    case "lbw": return `lbw b ${bowler}`;
    case "stumped": return fieldedBy ? `st ${fieldedBy} b ${bowler}` : `stumped b ${bowler}`;
    case "run out": return fieldedBy ? `run out (${fieldedBy})` : kind;
    case "hit wicket": return `hit wicket b ${bowler}`;
    default: return kind;
  }
}

function Innings({innings, ballsPerOver, label, revisedTarget}: {
  innings: InningsCard;
  ballsPerOver: number;
  label?: string;
  revisedTarget: boolean;
}) {
  const {score, batting, bowling, extras, dismissals, overs, target} = innings;
  const team = archiveTeams.get(score.team)!;
  const extrasTotal = Object.values(extras).reduce((total, amount) => total + amount, 0);
  const extrasBreakdown = (Object.keys(extrasLabels) as Array<keyof typeof extrasLabels>)
    .filter((key) => extras[key]).map((key) => `${extras[key]} ${extrasLabels[key]}`).join(", ");

  return <section className="archive-section archive-innings">
    <div className="section-heading">
      <div><h2>{team.name}{label ? ` · ${label}` : " innings"}</h2>
        {revisedTarget && target && !label && <p>Target {target.runs} runs in {target.overs} overs</p>}</div>
      <b>{score.runs}/{score.wickets} ({oversText(score.balls, ballsPerOver)} ov)</b>
    </div>
    <div className="archive-columns archive-innings-tables">
      <div className="panel table-scroll">
        <table className="performance-table archive-batting">
          <thead><tr><th scope="col">Batting</th><th scope="col">Dismissal</th><th scope="col">R</th><th scope="col">B</th>
            <th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
          <tbody>{batting.map((player) => <tr key={player.name}>
            <th scope="row">{player.name}<small className="compact-dismissal">{dismissalText(player.dismissal)}</small></th>
            <td>{dismissalText(player.dismissal)}</td>
            <td>{player.runs}</td><td>{player.balls}</td><td>{player.fours}</td><td>{player.sixes}</td>
            <td>{player.balls ? (100 * player.runs / player.balls).toFixed(2) : "—"}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Extras<small className="compact-dismissal">{extrasBreakdown}</small></th>
            <td>{extrasBreakdown || "—"}</td><td>{extrasTotal}</td><td colSpan={4} /></tr></tfoot>
        </table>
      </div>
      <div className="panel table-scroll">
        <table className="performance-table">
          <thead><tr><th scope="col">Bowling</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th>
            <th scope="col">W</th><th scope="col">Econ</th></tr></thead>
          <tbody>{bowling.map((player) => <tr key={player.name}>
            <th scope="row">{player.name}</th>
            <td>{oversText(player.balls, ballsPerOver)}</td><td>{player.maidens}</td><td>{player.runs}</td><td>{player.wickets}</td>
            <td>{player.balls ? (ballsPerOver * player.runs / player.balls).toFixed(2) : "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
    {dismissals.length > 0 && <p className="archive-note"><strong>Fall of wickets</strong>{" "}
      {dismissals.map((entry, index) => `${entry.runs}-${index + 1} (${entry.name}, ${oversText(entry.balls, ballsPerOver)})`).join(" · ")}
    </p>}
    {overs.length > 0 && <details className="panel archive-details">
      <summary>Over-by-over score</summary>
      <ol className="archive-over-scores">{overs.map((over) => <li key={over.over}><span>Over {over.over}</span><b>{over.runs}/{over.wickets}</b></li>)}</ol>
    </details>}
  </section>;
}
