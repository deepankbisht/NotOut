"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useCallback, useEffect, useMemo, useState} from "react";
import {BarChart3, ChevronDown, CircleDot, Copy, Flag, Play, RotateCcw, Trophy} from "lucide-react";
import {draftStorageKey, playersById, type Mode} from "../../lib/draft";
import {leagueMatches, playerScale, qualifyingWins, teamScale} from "../../lib/rules";
import type {Innings, Match, RunResult} from "../../lib/simulation";
import {Pitch} from "../pitch";
import {readRun} from "./run-storage";

const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
const draftRoute: Record<Mode, string> = {solo: "/play", daily: "/daily", practice: "/free"};
const fixtureLabel = (match: Match, index: number) => match.stage === "League stage" ? `League match ${index + 1}` : match.stage;

export function ResultsScreen({mode, summary}: {mode: Mode; summary: boolean}) {
  const [run, setRun] = useState<RunResult>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const saved = readRun(mode);
    if (saved) {
      setRun(saved);
      setLoading(false);
    } else if (mode === "daily") {
      fetch("/api/game", {signal: controller.signal}).then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) setRun(data.result ?? undefined);
      }).catch(() => {}).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    } else {
      setLoading(false);
    }
    return () => controller.abort();
  }, [mode]);

  return <main className="shell result-page">
    {run ? <Tournament result={run} mode={mode} summary={summary} /> : <section className="panel completed">
      <Trophy size={34} /><h1>{loading ? "Loading scorecard…" : "No tournament to show yet"}</h1>
      {!loading && <Link className="primary" href={draftRoute[mode]}>Draft your XI</Link>}
    </section>}
  </main>;
}

function Tournament({result, mode, summary}: {result: RunResult; mode: Mode; summary: boolean}) {
  const router = useRouter();
  const [revealed, setRevealed] = useState(summary ? result.matches.length : 0);
  const [selected, setSelected] = useState(summary ? result.matches.length - 1 : -1);
  const [automatic, setAutomatic] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempo, setTempo] = useState("85");
  const [copyState, setCopyState] = useState("");
  const [showLineup, setShowLineup] = useState(false);
  const finished = revealed === result.matches.length;
  const leagueLength = result.teamRating === undefined ? result.matches.filter((match) => match.stage === "League stage").length : leagueMatches;
  const shownLeague = result.matches.slice(0, Math.min(revealed, leagueLength));
  const shownLeagueWins = shownLeague.filter((match) => match.result === "Won").length;
  const captain = playersById.get(result.lineup.captain)?.name;
  const xi = result.lineup.ids.flatMap((id) => {
    const player = playersById.get(id);
    return player ? [player] : [];
  });
  const mvp = useMemo(() => {
    if (result.playerRatings) {
      const leader = [...result.playerRatings].sort((a, b) => (b.rating?.overall ?? 0) - (a.rating?.overall ?? 0))[0];
      return leader?.rating ? {name: leader.name, value: `${leader.rating.overall}/${playerScale}`} : undefined;
    }
    const leaders = result.matches[0].stats.map((stat) => ({
      name: stat.name,
      points: result.matches.reduce((sum, match) => sum + (match.stats.find((p) => p.id === stat.id)?.points?.total ?? 0), 0),
    }));
    const leader = leaders.sort((a, b) => b.points - a.points)[0];
    return leader ? {name: leader.name, value: `${leader.points.toFixed(1)} pts`} : undefined;
  }, [result]);

  useEffect(() => {
    if (!automatic || finished || playing) return;
    const timer = setTimeout(() => setPlaying(true), 350);
    return () => clearTimeout(timer);
  }, [automatic, finished, playing]);

  const finishMatch = useCallback(() => {
    setSelected(revealed);
    setRevealed(revealed + 1);
    setPlaying(false);
  }, [revealed]);

  function replay() {
    setRevealed(0);
    setSelected(-1);
    setAutomatic(false);
    setPlaying(false);
    setShowLineup(false);
    window.scrollTo({top: 0, behavior: "instant"});
  }

  function playAgain() {
    try {
      localStorage.removeItem(draftStorageKey(mode, ""));
      if (mode === "practice") localStorage.removeItem("cricket-draft:practice:open");
    } catch {
      // Navigation still works if the browser blocks storage access.
    }
    router.push(draftRoute[mode]);
  }

  async function copyResult() {
    try {
      await navigator.clipboard.writeText([
        `100xCricket · ${result.name}`, `${result.stage} · ${result.wins}/${result.matches.length} wins`,
        result.teamRating === undefined ? `${result.averagePoints?.toFixed(1) ?? "–"} avg pts` : `Team rating ${result.teamRating.toFixed(1)}/${teamScale}`,
        ...result.matches.map((match) => `${match.stage} vs ${match.opponent}: ${match.ours.runs}/${match.ours.wickets} – ${match.theirs.runs}/${match.theirs.wickets} (${match.result})`),
        "Playing XI", ...xi.map((p, i) => {
          const score = result.playerRatings?.find((entry) => entry.id === p.id)?.rating;
          return `${i + 1}. ${p.name} · ${p.club} ${p.year}${p.id === result.lineup.captain ? " (C)" : ""}${score ? ` · ${score.overall}/${playerScale}` : ""}`;
        }),
      ].join("\n"));
      setCopyState("Result copied");
    } catch {
      setCopyState("Clipboard unavailable");
    }
  }

  return <div className="tournament">
    <div className="draft-masthead">
      <div><p className="eyebrow"><Trophy size={16} /> ROAD TO THE FINAL</p><h1>Tournament run</h1>
        <p>{result.name} · {captain}, captain</p></div>
      <Link className="outline" href={draftRoute[mode]}>Draft room</Link>
    </div>
    <div className="tournament-controls">
      <div className="segments" aria-label="Playback mode">
        <button aria-pressed={!automatic} onClick={() => setAutomatic(false)}>Match by match</button>
        <button aria-pressed={automatic} onClick={() => setAutomatic(true)}>Automatic</button>
      </div>
      <label className="playback-speed">Speed <select value={tempo} onChange={(event) => setTempo(event.target.value)}>
        <option value="160">Slow</option><option value="85">Normal</option><option value="28">Fast</option>
      </select></label>
      <span className="reveal-count" role="status">{revealed} {revealed === 1 ? "match" : "matches"} revealed</span>
      {!finished && <button className="outline" onClick={() => {
        setPlaying(false);
        setAutomatic(false);
        setRevealed(result.matches.length);
        setSelected(result.matches.length - 1);
      }}>Show all results</button>}
    </div>
    {result.teamRating !== undefined && <div className="qualification-strip">
      <Flag size={16} /><strong>{shownLeague.length}/{leagueLength} league matches</strong>
      <span>{shownLeagueWins} win{shownLeagueWins === 1 ? "" : "s"} · {shownLeagueWins >= qualifyingWins
        ? "Semifinal qualified" : shownLeague.length === leagueLength ? "League stage complete" : `${qualifyingWins} wins to qualify`}</span>
    </div>}
    <div className="match-feed">
      {result.matches.slice(0, revealed).map((match, index) => <section key={index} className="panel revealed-match">
        <button className="match-result-row" aria-expanded={selected === index} onClick={() => setSelected(selected === index ? -1 : index)}>
          <span className="match-stage">{fixtureLabel(match, index)}</span>
          <strong>{match.opponent}</strong>
          <span className="match-score">{match.ours.runs}/{match.ours.wickets} <small>vs</small> {match.theirs.runs}/{match.theirs.wickets}</span>
          <span className={`outcome ${match.result.toLowerCase()}`}>{match.result}</span><ChevronDown size={17} />
        </button>
        {selected === index && <Scorecard result={result} match={match} />}
      </section>)}
      {playing && !finished && <LiveMatch key={revealed} match={result.matches[revealed]} stage={fixtureLabel(result.matches[revealed], revealed)}
        team={result.name} tempo={Number(tempo)} onComplete={finishMatch} />}
    </div>
    {revealed >= leagueLength && <details className="panel league-table">
      <summary>League standings <ChevronDown size={17} /></summary>
      <div className="table-scroll"><table className="performance-table">
        <thead><tr><th>Team</th><th>Played</th><th>Wins</th><th>NRR</th></tr></thead>
        <tbody>{result.standings.map((row, i) => <tr key={i} className={row.yours ? "your-team-row" : undefined}>
          <th>{i + 1}. {row.team}</th><td>{row.played}</td><td>{row.wins}</td><td>{row.nrr.toFixed(2)}</td></tr>)}</tbody>
      </table></div>
    </details>}
    {!finished && !playing && <section className="panel next-match">
      <span><Flag size={17} /> {revealed === 0 ? "Ready for the first match" : "Next match"}</span>
      <button className="primary" onClick={() => setPlaying(true)} disabled={automatic}><Play size={17} /> {automatic ? "Playing tournament…" : `Reveal match ${revealed + 1}`}</button>
    </section>}
    {finished && <section className="result-hero finish-card">
      <div><p className="hero-label"><Trophy size={17} /> FINAL RESULT</p><h2>{result.stage}</h2><p>{result.name}</p>
        {mvp && <p>Top performer <strong>{mvp.name}</strong> · {mvp.value}</p>}
        <div className="result-actions">
          <button className="primary" onClick={() => setShowLineup(!showLineup)} aria-expanded={showLineup}><BarChart3 size={17} /> Team card</button>
          <button className="outline" onClick={replay}><RotateCcw size={16} /> Replay</button>
          {mode !== "daily" && <button className="outline" onClick={playAgain}><Play size={16} /> Play again</button>}
          <Link className="outline" href="/rankings">Rankings</Link>
        </div>
      </div>
      <div className="result-metrics">
        <div className="result-metric"><strong>{result.wins}/{result.matches.length}</strong><span>Matches won</span></div>
        {result.teamRating === undefined
          ? <div className="result-metric"><strong>{result.averagePoints?.toFixed(1) ?? "–"}</strong><span>Avg. points per match</span></div>
          : <div className="result-metric"><strong>{result.teamRating.toFixed(1)}/{teamScale}</strong><span>Team rating</span></div>}
      </div>
    </section>}
    {showLineup && <section className="panel team-result-card">
      <div className="section-heading"><div><h2>{result.name}</h2><p>Final playing XI</p></div>
        <button className="outline" onClick={() => void copyResult()}><Copy size={16} /> Copy result</button></div>
      {copyState && <p role="status">{copyState}</p>}
      <div className="team-card-body"><Pitch players={xi} captain={result.lineup.captain} />
        <ol>{xi.map((p) => {
          const entry = result.playerRatings?.find((player) => player.id === p.id);
          const rating = entry?.rating;
          return <li key={p.id}><strong>{p.name}</strong> <span>{p.club} {p.year} · {p.role}</span>
            {p.id === result.lineup.captain && <b className="captain-tag">C</b>}{p.id === result.lineup.keeper && <b className="captain-tag">WK</b>}
            {rating && <b className="season-rating" title={`Performance ${rating.performance} · Impact ${rating.impact} · Importance ${rating.importance} · ${entry.gamesRated} rated matches`}>{rating.overall}/{playerScale}</b>}</li>;
        })}</ol>
      </div>
    </section>}
  </div>;
}

function LiveMatch({match, stage, team, tempo, onComplete}: {
  match: Match; stage: string; team: string; tempo: number; onComplete: () => void;
}) {
  const [step, setStep] = useState(0);
  const frames = useMemo(() => {
    const innings = [{name: team, data: match.ours}, {name: match.opponent, data: match.theirs}];
    if (match.battingFirst === "theirs") innings.reverse();
    return innings.flatMap(({name, data}) => {
      let total = 0;
      let wickets = 0;
      return data.overs.map((runs, over) => {
        total += runs;
        const events = data.highlights?.filter((event) => event.ball.startsWith(`${over}.`)) ?? [];
        wickets += events.filter((event) => event.kind === "wicket").length;
        const complete = over === data.overs.length - 1;
        return {
          name, score: `${total}/${complete ? data.wickets : wickets}`,
          overs: overs(complete ? data.balls : (over + 1) * 6),
          event: events.at(-1)?.text,
        };
      });
    });
  }, [match, team]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!frames.length || step === frames.length - 1) onComplete();
      else setStep(step + 1);
    }, Math.max(tempo, !frames.length || step === frames.length - 1 ? 230 : 0));
    return () => clearTimeout(timer);
  }, [frames.length, onComplete, step, tempo]);

  const frame = frames[step];
  return <section className="panel live-match" aria-label="Match in progress">
    <div className="live-match-heading"><span>{stage} · vs {match.opponent}</span><button className="quiet" onClick={onComplete}>Skip to score</button></div>
    <div className="live-score"><strong>{frame?.score ?? "–"}</strong>
      <div><b>{frame?.name}</b><span>{frame?.overs} overs</span></div></div>
    <p>{frame?.event ?? "Following the innings…"}</p>
    <progress value={step + 1} max={frames.length || 1} aria-label="Match playback progress" />
  </section>;
}

function Scorecard({result, match}: {result: RunResult; match: Match}) {
  const innings = [{name: result.name, data: match.ours}, {name: match.opponent, data: match.theirs}];
  const rated = match.teamRating !== undefined;
  if (match.battingFirst === "theirs") innings.reverse();
  return <div className="revealed-body">
    <div className="score-strip">
      <div><span>{result.name}</span><strong>{match.ours.runs}/{match.ours.wickets}</strong><small>{overs(match.ours.balls)} overs</small></div>
      <span className="versus">{match.margin}</span>
      <div><span>{match.opponent}</span><strong>{match.theirs.runs}/{match.theirs.wickets}</strong><small>{overs(match.theirs.balls)} overs</small></div>
    </div>
    {innings.some(({data}) => data.highlights?.length) && <div className="innings-highlights">
      {innings.map(({name, data}) => <Highlights key={name + data.runs} name={name} innings={data} />)}
    </div>}
    <div className="table-scroll">
      <table className={`performance-table${rated ? " rated-scorecard" : ""}`}>
        <thead><tr><th>Player</th><th>Batting</th><th>Bowling</th>
          {rated ? <><th>Fielding</th><th title="Execution for the player's opportunities">Performance</th>
            <th title="Value of runs, wickets and fielding">Impact</th><th title="Workload and pressure contributions">Importance</th><th>Rating /{playerScale}</th></>
            : <><th>Field pts</th><th>Points</th></>}</tr></thead>
        <tbody>{match.stats.map((stat) => <tr key={stat.id}><th>{stat.name} {stat.id === result.lineup.captain && <span className="captain-tag">C</span>}</th>
          <td>{stat.faced || stat.out ? `${stat.runs}${stat.out ? "" : "*"} (${stat.faced})` : "–"}</td>
          <td>{stat.balls ? `${stat.wickets}/${stat.conceded} (${overs(stat.balls)})` : "–"}</td>
          {rated ? <><td>{stat.catches || stat.stumpings || stat.runOuts
            ? [stat.catches && `${stat.catches} ct`, stat.stumpings && `${stat.stumpings} st`, stat.runOuts && `${stat.runOuts} ro`].filter(Boolean).join(" · ") : "–"}</td>
            <td>{stat.rating?.performance ?? "–"}</td><td>{stat.rating?.impact ?? "–"}</td>
            <td>{stat.rating?.importance ?? "–"}</td><td className="rating-cell">{stat.rating?.overall ?? "–"}</td></>
            : <><td>{stat.points?.field || "–"}</td><td>{stat.points?.total ?? "–"}</td></>}</tr>)}
        </tbody><tfoot><tr><th colSpan={rated ? 7 : 4}>{rated ? "Team match rating" : "Team performance points"}</th>
          <td>{rated ? `${match.teamRating?.toFixed(1)}/${teamScale}` : match.points}</td></tr></tfoot>
      </table>
    </div>
  </div>;
}

function Highlights({name, innings}: {name: string; innings: Innings}) {
  return <details>
    <summary><CircleDot size={15} /> {name} innings highlights <ChevronDown size={15} /></summary>
    <ul>{innings.highlights?.map((event, i) => <li key={i} className={event.kind}>
      <time>{event.ball}</time><span>{event.text}</span></li>) ?? <li>No highlights recorded</li>}</ul>
  </details>;
}
