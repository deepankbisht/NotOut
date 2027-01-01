"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useCallback, useEffect, useMemo, useState} from "react";
import {BarChart3, ChevronDown, Copy, Download, Flag, Link2, Play, RotateCcw, Trophy} from "lucide-react";
import {playersById, preferredRatedPlayer, roleNames, roles, type Mode} from "../../lib/draft";
import {seasonRatingDetails} from "../../lib/ratings";
import {brandName} from "../../lib/brand";
import {bowlingPlans, scheduledOvers} from "../../lib/bowling-plan";
import {matchMargin} from "../../lib/match-report";
import {ChallengeButton} from "../challenge";
import {useShareLink, wifiUnavailable} from "../share";
import {challengeLink, freeDraftLink} from "../../lib/lineup-link";
import {eliteOpponentStrength, leagueMatches, minimumBowlingOptions, qualificationStatus, teamScale} from "../../lib/rules";
import type {Match} from "../../lib/simulation";
import {clearDraft} from "../draft-session";
import {MyRanks, type RankPair} from "../rankings/board";
import {anonymous, ownSide, qualifiesForName, withTeamName} from "../../lib/team-name";
import {TeamNameDialog} from "./team-name-dialog";
import {Pitch} from "../pitch";
import {LiveMatch} from "./live-match";
import {clearRun, replaceRun, playbackTempo, readRun, rememberPlayback, type Delivery, type PlaybackSpeed, type SavedRun} from "./run-storage";
import {Scorecard} from "./scorecard";
import {TournamentStats} from "./tournament-stats";

const draftRoute: Record<Mode, string> = {solo: "/play", daily: "/daily", practice: "/free"};
const speedOptions = Object.keys(playbackTempo) as PlaybackSpeed[];
const fixtureLabel = (match: Match, index: number) => match.stage === "League stage" ? `League match ${index + 1}` : match.stage;

export function ResultsScreen({mode, summary}: {mode: Mode; summary: boolean}) {
  const router = useRouter();
  const [run, setRun] = useState<SavedRun>();
  const [returning, setReturning] = useState(false);

  useEffect(() => {
    const saved = readRun(mode);
    if (saved) {
      setRun(saved);
    } else {
      setReturning(true);
      router.replace(draftRoute[mode]);
    }
  }, [mode, router]);

  return <main className="shell result-page">
    {run ? <Tournament saved={run} mode={mode} summary={summary} /> : <section className="panel completed">
      <Trophy size={34} /><h1>{returning ? "Returning to the draft…" : "Loading scorecard…"}</h1>
      <Link className="primary" href={draftRoute[mode]}>Draft your XI</Link>
    </section>}
  </main>;
}

function Tournament({saved, mode, summary}: {saved: SavedRun; mode: Mode; summary: boolean}) {
  const router = useRouter();
  const {playback} = saved;
  const [record, setRecord] = useState(saved.result);
  const [position, setPosition] = useState<RankPair>();
  const [answered, setAnswered] = useState(false);
  const [initial, setInitial] = useState(playback);
  const [revealed, setRevealed] = useState(playback?.revealed ?? (summary ? record.matches.length : 0));
  const finished = revealed === record.matches.length;
  const result = useMemo(() => !finished && record.name === anonymous
    ? withTeamName(record, ownSide) : record, [finished, record]);
  const [automatic, setAutomatic] = useState(playback?.automatic ?? false);
  const [playing, setPlaying] = useState(playback ? Boolean(playback.live) : !summary && result.matches.length > 0);
  const [speed, setSpeed] = useState<PlaybackSpeed>(playback?.speed ?? "Normal");
  const shareLink = useShareLink();
  const [copyState, setCopyState] = useState<{message: string; link?: string; text?: string}>();
  const [downloadState, setDownloadState] = useState("");
  const [showLineup, setShowLineup] = useState(false);
  const rival = result.rival;
  const draftHref = rival ? challengeLink(rival) : draftRoute[mode];
  const bowlingPlan = result.lineup.bowlingPlan ?? "balanced";
  const day = record.lineup.draft?.seed;
  const publish = useCallback((name: string) => {
    const next = withTeamName(record, name);
    replaceRun(mode, record, next);
    setRecord(next);
    setAnswered(true);
    setCopyState(undefined);
  }, [record, mode]);
  useEffect(() => {
    // Another tab can finish the naming step first.
    if (!answered && position?.namePending === false && position.teamName) publish(position.teamName);
  }, [position, answered, publish]);
  const ultraFast = speed === "Ultra fast";
  const live = playing && !finished ? result.matches[revealed] : undefined;
  const current = live ? undefined : result.matches[revealed - 1];
  const previousMatches = result.matches.slice(0, current ? revealed - 1 : revealed);
  const leagueLength = result.teamRating === undefined ? result.matches.filter((match) => match.stage === "League stage").length : leagueMatches;
  const shownLeague = result.matches.slice(0, Math.min(revealed, leagueLength));
  const shownLeagueWins = shownLeague.filter((match) => match.result === "Won").length;
  const nrr = result.standings.find((row) => row.yours)?.nrr;
  const captain = playersById.get(result.lineup.captain)?.name;
  const xi = result.lineup.ids.flatMap((id) => {
    const player = playersById.get(id);
    return player ? [player] : [];
  });
  const bowlingRotation = (result.lineup.bowlingOrder ?? []).slice(0, minimumBowlingOptions).flatMap((id) => {
    const player = playersById.get(id);
    return player ? [player] : [];
  });
  const roleLeaders = useMemo(() => {
    const seasonRatings = result.playerRatings;
    if (seasonRatings) {
      return roles.flatMap((role) => {
        const candidates = seasonRatings.filter((player) => player.rating?.role === role);
        const leader = preferredRatedPlayer(candidates, (player) => player.rating?.overall);
        return leader?.rating ? [{
          label: `Top ${roleNames[role].toLowerCase()}`, name: leader.name, value: String(leader.rating.overall),
        }] : [];
      });
    }
    const leaders = result.matches[0].stats.map((stat) => ({
      name: stat.name,
      points: result.matches.reduce((sum, match) => sum + (match.stats.find((p) => p.id === stat.id)?.points?.total ?? 0), 0),
    }));
    const leader = leaders.sort((a, b) => b.points - a.points)[0];
    return leader ? [{label: "Top performer", name: leader.name, value: `${leader.points.toFixed(1)} pts`}] : [];
  }, [result]);

  const saveProgress = useCallback((delivery?: Delivery) => {
    rememberPlayback(mode, record, {revealed, automatic, speed, live: delivery});
  }, [mode, record, revealed, automatic, speed]);

  useEffect(() => {
    if (!live) saveProgress();
  }, [live, saveProgress]);

  useEffect(() => {
    if (!automatic || finished || playing) return;
    const timer = setTimeout(() => setPlaying(true), ultraFast ? 75 : 350);
    return () => clearTimeout(timer);
  }, [automatic, finished, playing, ultraFast]);

  const finishMatch = useCallback(() => {
    setRevealed(revealed + 1);
    setPlaying(false);
  }, [revealed]);

  function replay() {
    setInitial(undefined);
    setRevealed(0);
    setAutomatic(false);
    setPlaying(result.matches.length > 0);
    setShowLineup(false);
    setCopyState(undefined);
    setDownloadState("");
    window.scrollTo({top: 0, behavior: "instant"});
  }

  function playAgain() {
    clearDraft(mode);
    clearRun(mode);
    router.push(draftRoute[mode]);
  }

  async function downloadCard() {
    setDownloadState("Preparing card…");
    try {
      const {downloadTeamCard} = await import("./team-card");
      await downloadTeamCard(result);
      setDownloadState("");
    } catch {
      setDownloadState("Download unavailable. Open Team card to copy your result.");
    }
  }

  async function copyResult(linkOnly = false) {
    const text = linkOnly ? await shareLink(freeDraftLink(result.lineup)) : [
        `${brandName} · ${result.name}`, `${result.stage} · ${result.wins}/${result.matches.length} wins`,
        result.teamRating === undefined ? `${result.averagePoints?.toFixed(1) ?? "–"} avg pts` : `Team rating ${result.teamRating.toFixed(1)}/${teamScale}`,
        ...result.matches.flatMap((match) => [
          `${match.stage} vs ${match.opponent}${match.opponentStrength === undefined ? "" : ` (${match.opponentStrength}/${teamScale} strength)`}: ${match.ours.runs}/${match.ours.wickets} – ${match.theirs.runs}/${match.theirs.wickets} (${match.result})`,
          ...(match.superOvers ?? []).map(({ours, theirs}, index) => `Super Over ${index + 1}: ${ours.runs}/${ours.wickets} – ${theirs.runs}/${theirs.wickets}`),
        ]),
        "Playing XI", ...xi.map((p, i) => {
          const score = result.playerRatings?.find((entry) => entry.id === p.id)?.rating;
          const captain = p.id === result.lineup.captain ? " (C)" : "";
          const keeper = p.id === result.lineup.keeper ? " (WK)" : "";
          return `${i + 1}. ${p.name} · ${p.club} ${p.year} · ${roleNames[p.role]}${captain}${keeper}${score ? ` · ${score.overall}` : ""}`;
        }),
        ...(bowlingRotation.length ? ["Bowling rotation · " + bowlingPlans[bowlingPlan].label, ...bowlingRotation.map((player, index) => `${index + 1}. ${player.name}`)] : []),
      ].join("\n");
    if (text === null) {
      setCopyState({message: wifiUnavailable});
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopyState({message: linkOnly ? "XI link copied. Friends can preview your XI and play against it." : "Result copied"});
    } catch {
      setCopyState(linkOnly ? {message: "Select and copy the XI link.", link: text}
        : {message: "Select and copy the result.", text});
    }
  }

  return <div className="tournament">
    <div className="draft-masthead">
      <div><h1>{rival ? "Head-to-head scorecard" : "Tournament scorecard"}</h1>
        <p>{result.name} · {captain}, captain</p></div>
      <Link className="outline" href={draftHref}>Draft room</Link>
    </div>
    {!finished && <div className="tournament-controls">
      {!rival && <div className="segments" aria-label="Playback mode">
        <button aria-pressed={!automatic} onClick={() => setAutomatic(false)}>Match by match</button>
        <button aria-pressed={automatic} onClick={() => setAutomatic(true)}>Automatic</button>
      </div>}
      <div className="playback-speed">
        <span id="playback-speed-label">Speed</span>
        <div className="segments" role="group" aria-labelledby="playback-speed-label">
          {speedOptions.map((option) => <button type="button" key={option} aria-pressed={speed === option}
            onClick={() => setSpeed(option)}>{option}</button>)}
        </div>
      </div>
      {!rival && <><span className="reveal-count" role="status">{revealed} {revealed === 1 ? "match" : "matches"} completed</span>
      <button className="outline" onClick={() => {
        setPlaying(false);
        setAutomatic(false);
        setRevealed(result.matches.length);
      }}>Show all results</button></>}
    </div>}
    {!finished && !rival && result.teamRating !== undefined && <div className="qualification-strip">
      <Flag size={16} /><strong>{shownLeague.length}/{leagueLength} league matches</strong>
      <span>{shownLeagueWins} win{shownLeagueWins === 1 ? "" : "s"} · {qualificationStatus(shownLeague.length, shownLeagueWins)}</span>
    </div>}
    {live && <LiveMatch key={revealed} match={live} stage={fixtureLabel(live, revealed)} team={result.name}
      initial={initial?.revealed === revealed ? initial.live : undefined} onProgress={saveProgress}
      strength={<OpponentStrength match={live} />} tempo={playbackTempo[speed]} ultraFast={ultraFast} onComplete={finishMatch} />}
    {!finished && !playing && <section className="panel next-match">
      <span><Flag size={17} />{automatic ? "Next match starts shortly" : result.matches[revealed].opponent}</span>
      <button className="primary" onClick={() => setPlaying(true)} disabled={automatic}><Play size={17} /> Play match {revealed + 1}</button>
    </section>}
    {finished && <section className="result-hero finish-card">
      <div><p className="hero-label"><Trophy size={17} /> {rival ? "T20 • UNRANKED" : `FINAL RESULT · ${revealed} matches completed`}</p>
        <h2>{rival ? matchMargin(result.matches[0]) : result.stage}</h2>
        {rival ? <p>{result.name} · {bowlingPlans[bowlingPlan].label} vs {rival.name} · {bowlingPlans[rival.bowlingPlan ?? "balanced"].label}</p>
          : <p>{result.name}{result.leagueWins !== undefined && ` · ${result.leagueWins} league wins`}</p>}
        {!rival && result.playerRatings && roleLeaders.length > 0 && <p className="rating-label">IPL season ratings</p>}
        {!rival && roleLeaders.length > 0 && <ul className="result-role-leaders" aria-label={result.playerRatings ? "Top-rated players by role" : "Top performer"}>
          {roleLeaders.map(({label, name, value}) => <li key={label}><span>{label}</span><strong>{name}</strong><b>{value}</b></li>)}
        </ul>}
        {mode === "daily" && <MyRanks day={day} onPosition={setPosition} />}
        <div className="result-actions">
          <button className="primary" onClick={() => setShowLineup(!showLineup)} aria-expanded={showLineup}><BarChart3 size={17} /> Team card</button>
          <button className="outline" onClick={downloadCard} disabled={downloadState === "Preparing card…"}>
            <Download size={16} /> Download team card</button>
          <button className="outline" onClick={replay}><RotateCcw size={16} /> Replay</button>
          {rival ? <Link className="outline" href={draftHref}><Play size={16} /> Set up rematch</Link> : mode !== "daily" && <button className="outline" onClick={playAgain}><Play size={16} /> Play again</button>}
          {mode === "daily" ? <Link className="outline" href="/rankings">Rankings</Link>
            : <Link className="outline" href="/daily">Play ranked</Link>}
          {rival ? <ChallengeButton lineup={result.lineup} /> : mode !== "daily" && <Link className="outline" href="/free?invite=1">Challenge a friend</Link>}
        </div>
        {downloadState && <p role="status">{downloadState}</p>}
      </div>
      <div className="result-metrics">
        {rival ? (["ours", "theirs"] as const).map(side => {
          const innings = result.matches[0][side];
          return <div key={side} className="result-metric"><strong>{innings.runs}/{innings.wickets}</strong>
            <span>{side === "ours" ? "Your XI" : rival.name}</span></div>;
        }) : <div className="result-metric"><strong>{result.wins}/{result.matches.length}</strong><span>Matches won</span></div>}
        {nrr !== undefined && <div className="result-metric"><strong>{nrr.toFixed(3)}</strong><span>League NRR</span></div>}
        {result.teamRating === undefined
          ? <div className="result-metric"><strong>{result.averagePoints?.toFixed(1) ?? "–"}</strong><span>Avg. points per match</span></div>
          : <div className="result-metric"><strong>{result.teamRating.toFixed(1)}/{teamScale}</strong><span>Team rating</span></div>}
      </div>
    </section>}
    {finished && mode === "daily" && day && !answered && position?.namePending &&
      qualifiesForName(position.daily?.rank, position.all?.rank) &&
      <TeamNameDialog day={day} daily={position.daily?.rank} all={position.all?.rank} onDecide={publish} />}
    {finished && !rival && <TournamentStats matches={result.matches} />}
    {showLineup && <section className="panel team-result-card">
      <div className="section-heading"><div><h2>{result.name}</h2><p>Final playing XI</p></div>
        <button className="outline" onClick={() => void copyResult(true)}><Link2 size={16} /> Copy XI link</button>
        <button className="outline" onClick={() => void copyResult()}><Copy size={16} /> Copy result</button></div>
      {copyState && <div className="challenge-share">
        <p role="status">{copyState.message}</p>
        {copyState.link && <input readOnly aria-label="Playing XI link" value={copyState.link} onFocus={e => e.currentTarget.select()} />}
        {copyState.text && <textarea readOnly aria-label="Tournament result" value={copyState.text} rows={6} onFocus={e => e.currentTarget.select()} />}
      </div>}
      <div className="team-card-body"><Pitch players={xi} captain={result.lineup.captain} />
        <ol>{xi.map((p) => {
          const entry = result.playerRatings?.find((player) => player.id === p.id);
          const rating = entry?.rating;
          return <li key={p.id}><strong>{p.name}</strong> <span>{p.club} {p.year} · {p.role}</span>
            {p.id === result.lineup.captain && <b className="captain-tag">C</b>}{p.id === result.lineup.keeper && <b className="captain-tag">WK</b>}
            {rating && <b className="season-rating" title={seasonRatingDetails(rating)}>{rating.overall}</b>}</li>;
        })}</ol>
      </div>
      {bowlingRotation.length > 0 && <section className="result-bowling-order">
        <h3>Bowling rotation</h3>
        <p>{bowlingPlans[bowlingPlan].label} · {bowlingPlans[bowlingPlan].detail}</p>
        <ol>{bowlingRotation.map((player, i) => <li key={player.id}>{player.name} · Overs {scheduledOvers(bowlingPlan, i).join(", ")}</li>)}</ol>
      </section>}
    </section>}
    {current && <section key={revealed} className="panel current-match" aria-label="Current match scorecard">
      <header className="match-summary-row">
        <span className="match-stage">{fixtureLabel(current, revealed - 1)}</span>
        <span className="match-opponent"><strong>{current.opponent}</strong><OpponentStrength match={current} /></span>
        <span className={`outcome ${current.result.toLowerCase()}`}>{current.result}</span>
      </header>
      <Scorecard result={result} match={current} />
    </section>}
    {!rival && revealed >= leagueLength && <details className="panel league-table">
      <summary>League standings <ChevronDown size={17} /></summary>
      <div className="table-scroll"><table className="performance-table">
        <thead><tr><th>Team</th><th>Played</th><th>Wins</th><th>NRR</th></tr></thead>
        <tbody>{result.standings.map((row, i) => <tr key={i} className={row.yours ? "your-team-row" : undefined}>
          <th>{i + 1}. {row.team}</th><td>{row.played}</td><td>{row.wins}</td><td>{row.nrr.toFixed(3)}</td></tr>)}</tbody>
      </table></div>
    </details>}
    {previousMatches.length > 0 && <section className="panel previous-matches" aria-labelledby="previous-matches-title">
      <h2 id="previous-matches-title">Previous matches</h2>
      <ul>{previousMatches.map((match, index) => <li className="match-summary-row" key={index}>
        <span className="match-stage">{fixtureLabel(match, index)}</span>
        <span className="match-opponent"><strong>{match.opponent}</strong></span>
        <span className={`outcome ${match.result.toLowerCase()}`}>{match.result}</span>
      </li>)}</ul>
    </section>}
  </div>;
}

function OpponentStrength({match}: {match: Match}) {
  if (match.opponentStrength === undefined) return null;
  const elite = match.stage !== "League stage" && match.opponentStrength >= eliteOpponentStrength;
  return <small className={`opponent-strength${elite ? " elite-opponent" : ""}`}>
    {elite ? "Elite" : "Strength"} {match.opponentStrength}/{teamScale}
  </small>;
}
