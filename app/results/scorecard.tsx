import {ChevronDown, CircleDot} from "lucide-react";
import {roleNames} from "../../lib/draft";
import {formatOvers as overs} from "../../lib/match-playback";
import {seasonRatingDetails} from "../../lib/ratings";
import {teamScale} from "../../lib/rules";
import type {Innings, Match, Performance, RunResult, SuperOver} from "../../lib/simulation";

type ScorecardTeam = {
  name: string;
  score: Innings;
  players: Performance[];
  captain?: string;
  keeper?: string;
};

export function Scorecard({result, match}: {result: RunResult; match: Match}) {
  const ours = {name: result.name, score: match.ours, players: match.stats,
    captain: result.lineup.captain, keeper: result.lineup.keeper};
  const theirs = {name: match.opponent, score: match.theirs, players: match.opponentStats ?? [], keeper: match.opponentKeeper};
  const innings = match.battingFirst === "theirs" ? [theirs, ours] : [ours, theirs];
  const hasFullFigures = theirs.players.length > 0;
  const margin = match.result === "Tied" ? "Match tied"
    : match.margin === "Super Over" ? `${match.result} in the Super Over`
      : match.margin === "Higher league seed" ? `${match.result} on league seeding` : `${match.result} by ${match.margin}`;
  const rating = match.teamRating !== undefined ? `${match.teamRating.toFixed(1)}/${teamScale}` : undefined;

  return <div className="match-scorecard-body">
    <div className="score-strip">
      <div><span>{ours.name}</span><strong>{ours.score.runs}/{ours.score.wickets}</strong><small>{overs(ours.score.balls)} overs</small></div>
      <span className="versus">{margin}</span>
      <div><span>{theirs.name}</span><strong>{theirs.score.runs}/{theirs.score.wickets}</strong><small>{overs(theirs.score.balls)} overs</small></div>
    </div>
    {!!match.superOvers?.length && <ul className="super-over-scores" aria-label="Super Over scores">
      {match.superOvers.map((round, index) => <SuperOverScore key={index} round={round}
        number={index + 1} ours={ours} theirs={theirs} />)}
    </ul>}
    {hasFullFigures ? <>
      <InningsTables batting={innings[0]} bowling={innings[1]} />
      <InningsTables batting={innings[1]} bowling={innings[0]} />
    </> : <p className="scorecard-note">This saved match includes player figures for your XI.</p>}
    {innings.some(({score}) => score.highlights?.length) && <div className="innings-highlights">
      {innings.map((team, index) => <Highlights key={index} name={team.name} innings={team.score} />)}
    </div>}
    {hasFullFigures ? <details className="scorecard-details">
      <summary>
        <span>Player ratings and fielding</span>
        {rating && <span>Team match rating <strong>{rating}</strong></span>}
        <ChevronDown size={16} />
      </summary>
      <PlayerSummary match={match} lineup={result.lineup} showFigures={false} />
    </details> : <PlayerSummary match={match} lineup={result.lineup} showFigures />}
  </div>;
}

function InningsTables({batting, bowling, superOver = false}: {
  batting: ScorecardTeam; bowling: ScorecardTeam; superOver?: boolean;
}) {
  const dismissal = (p: Performance) => !hasBatted(p) ? "Did not bat" : p.out ? p.dismissal ?? "Out" : "Not out";
  const batters = superOver ? batting.players.filter(hasBatted) : batting.players;
  const bowlers = bowling.players.filter((player) => player.balls || player.conceded)
    .sort((a, b) => (a.firstBowlingOver ?? 20) - (b.firstBowlingOver ?? 20));
  const wides = batting.score.deliveries?.filter((delivery) => delivery === "wide").length;
  return <div className="match-innings-tables">
    <div className="panel table-scroll">
      <table className="performance-table match-batting-table">
        <caption>{batting.name} · Batting</caption>
        <thead><tr><th scope="col">Batter</th><th scope="col">Dismissal</th><th scope="col">R</th><th scope="col">B</th>
          <th scope="col">4s</th><th scope="col">6s</th><th scope="col"><abbr title="Strike rate">SR</abbr></th></tr></thead>
        <tbody>{batters.map((player) => <tr key={player.id}>
          <th scope="row"><PlayerName player={player} team={batting} />
            <small className="compact-dismissal">{dismissal(player)}</small></th>
          {hasBatted(player) ? <>
            <td>{dismissal(player)}</td>
            <td>{player.runs}</td><td>{player.faced}</td><td>{player.fours ?? "—"}</td><td>{player.sixes ?? "—"}</td>
            <td>{player.faced ? (100 * player.runs / player.faced).toFixed(2) : "—"}</td>
          </> : <><td>Did not bat</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></>}
        </tr>)}</tbody>
        <tfoot>
          {wides !== undefined && <tr><th scope="row">Extras<small className="compact-dismissal">{wides} {wides === 1 ? "wide" : "wides"}</small></th>
            <td>{wides} {wides === 1 ? "wide" : "wides"}</td>
            <td>{wides}</td><td colSpan={4} /></tr>}
          <tr><th scope="row">Total<small className="compact-dismissal">{overs(batting.score.balls)} overs</small></th>
            <td>{overs(batting.score.balls)} overs</td>
            <td colSpan={5}>{batting.score.runs}/{batting.score.wickets}</td></tr>
        </tfoot>
      </table>
    </div>
    <div className="panel table-scroll">
      <table className="performance-table">
        <caption>{bowling.name} · Bowling</caption>
        <thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th>
          <th scope="col">W</th><th scope="col"><abbr title="Wides">Wd</abbr></th><th scope="col">Econ</th></tr></thead>
        <tbody>{bowlers.map((player) => <tr key={player.id}>
          <th scope="row"><PlayerName player={player} team={bowling} /></th>
          <td>{overs(player.balls)}</td><td>{player.maidens ?? "—"}</td><td>{player.conceded}</td><td>{player.wickets}</td>
          <td>{player.wides ?? "—"}</td><td>{player.balls ? (6 * player.conceded / player.balls).toFixed(2) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

function hasBatted(player: Performance) {
  return Boolean(player.batted || player.faced || player.out);
}

function PlayerName({player, team}: {player: Performance; team: Pick<ScorecardTeam, "captain" | "keeper">}) {
  return <>{player.name}
    {player.id === team.captain && <span className="captain-tag" title="Captain">C</span>}
    {player.id === team.keeper && <span className="captain-tag" title="Wicketkeeper">WK</span>}
  </>;
}

function SuperOverScore({round, number, ours, theirs}: {
  round: SuperOver; number: number; ours: ScorecardTeam; theirs: ScorecardTeam;
}) {
  const summary = <><span>Super Over {number}</span><strong>
    {round.ours.runs}/{round.ours.wickets} vs {round.theirs.runs}/{round.theirs.wickets}</strong></>;
  if (!round.stats || !round.opponentStats) return <li>{summary}</li>;
  const first = {...ours, score: round.ours, players: round.stats};
  const second = {...theirs, score: round.theirs, players: round.opponentStats};
  return <li><details>
    <summary>{summary}<ChevronDown size={15} /></summary>
    <InningsTables batting={first} bowling={second} superOver />
    <InningsTables batting={second} bowling={first} superOver />
  </details></li>;
}

function PlayerSummary({match, lineup, showFigures}: {
  match: Match; lineup: RunResult["lineup"]; showFigures: boolean;
}) {
  const rated = match.teamRating !== undefined;
  return <div className="table-scroll">
    <table className={rated && showFigures ? "performance-table rated-scorecard" : "performance-table"}>
      <thead><tr><th scope="col">Player</th>{showFigures && <><th scope="col">Batting</th><th scope="col">Bowling</th></>}
        {rated ? <><th scope="col">Fielding</th><th scope="col">Season performance</th>
          <th scope="col">Season impact</th><th scope="col">Rating</th></>
          : <><th scope="col">Field pts</th><th scope="col">Points</th></>}</tr></thead>
      <tbody>{match.stats.map((stat) => <tr key={stat.id}>
        <th scope="row"><PlayerName player={stat} team={lineup} />
          {stat.rating && <span className="scorecard-role">{roleNames[stat.rating.role]}</span>}</th>
        {showFigures && <>
          <td>{hasBatted(stat) ? `${stat.runs}${stat.out ? "" : "*"} (${stat.faced})` : "—"}</td>
          <td>{stat.balls || stat.conceded ? `${stat.wickets}/${stat.conceded} (${overs(stat.balls)})` : "—"}</td>
        </>}
        {rated ? <><td>{[stat.catches && `${stat.catches} ct`, stat.stumpings && `${stat.stumpings} st`,
          stat.runOuts && `${stat.runOuts} ro`].filter(Boolean).join(" · ") || "—"}</td>
          <td>{stat.rating?.performance ?? "—"}</td><td>{stat.rating?.impact ?? "—"}</td>
          <td className="rating-cell" title={stat.rating ? seasonRatingDetails(stat.rating) : undefined}>{stat.rating?.overall ?? "—"}</td></>
          : <><td>{stat.points?.field || "—"}</td><td>{stat.points?.total ?? "—"}</td></>}
      </tr>)}</tbody>
      {showFigures && <tfoot><tr><th colSpan={rated ? 6 : 4}>{rated ? "Team match rating" : "Team performance points"}</th>
        <td>{rated ? `${match.teamRating?.toFixed(1)}/${teamScale}` : match.points}</td></tr></tfoot>}
    </table>
  </div>;
}

function Highlights({name, innings}: {name: string; innings: Innings}) {
  return <details>
    <summary><CircleDot size={15} /> {name} innings highlights <ChevronDown size={15} /></summary>
    <ul>{innings.highlights?.map((event, i) => <li key={i} className={event.kind}>
      <time>{event.ball}</time><span>{event.text}</span></li>) ?? <li>No highlights recorded</li>}</ul>
  </details>;
}
