import {useEffect, useMemo, useState, type ReactNode} from "react";
import {Pause, Play, SkipForward} from "lucide-react";
import {formatOvers, matchPlayback, nextOverStep, runRate} from "../../lib/match-playback";
import type {Match} from "../../lib/simulation";
import type {Delivery} from "./run-storage";
import {chasePressure} from "../../lib/match-model";
import {MatchConditions} from "./match-conditions";

export function LiveMatch({match, stage, team, tempo, ultraFast, strength, initial, onProgress, onComplete}: {
  match: Match;
  stage: string;
  team: string;
  tempo: number;
  ultraFast: boolean;
  strength: ReactNode;
  initial?: Delivery;
  onProgress: (delivery: Delivery) => void;
  onComplete: () => void;
}) {
  const [step, setStep] = useState(initial?.step ?? 0);
  const [paused, setPaused] = useState(initial?.paused ?? false);
  const frames = useMemo(() => matchPlayback(match), [match]);
  const frame = frames[step];
  const last = step === frames.length - 1;

  useEffect(() => {
    onProgress({step, paused});
  }, [onProgress, step, paused]);

  useEffect(() => {
    if (paused) return;
    const delay = ultraFast
      ? last ? 100 : frame.pace === "start" ? 55 : tempo
      : last ? 700 : frame.pace === "start" ? 600 : frame.pace === "over" ? tempo * 4
        : frame.pace === "highlight" ? Math.max(240, tempo) : tempo;
    const timer = setTimeout(() => {
      if (last) onComplete();
      else setStep(ultraFast ? nextOverStep(frames, step) : step + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [frame.pace, frames, last, onComplete, paused, step, tempo, ultraFast]);

  const needed = frame.target === undefined ? undefined : Math.max(0, frame.target - frame.score.runs);
  const pressure = chasePressure(needed ?? Infinity,frame.ballsLeft,frame.score.wickets ?? 0);

  return <section className="panel live-match" aria-label="Match in progress" data-paused={paused}>
    <div className="live-match-heading">
      <div className="live-match-stage"><strong>{stage}</strong>{strength}</div>
      <div className="live-match-actions">
        <button type="button" className="quiet" onClick={() => setPaused(!paused)}>
          {paused ? <><Play size={14} fill="currentColor" /> Resume</> : <><Pause size={14} fill="currentColor" /> Pause</>}
        </button>
        <button type="button" className="quiet" onClick={onComplete}><SkipForward size={15} /> Skip to score</button>
      </div>
    </div>
    <MatchConditions match={match} team={team}/>
    <div className="live-scoreboard" aria-label="Live score">
      {(["ours", "theirs"] as const).map((side) => {
        const score = frame.scores[side];
        const batting = frame.batting === side && !frame.complete;
        return <div key={side} className="live-innings" data-batting={batting}>
          <strong className="live-team">{side === "ours" ? team : match.opponent}</strong>
          <span className="live-runs">{score ? `${score.runs}${score.wickets === null ? "" : `/${score.wickets}`}` : "—"}</span>
          <span className="live-overs">{score ? `${formatOvers(score.balls)} ov${batting ? " · Batting" : ""}` : "Yet to bat"}</span>
        </div>;
      })}
    </div>
    <div className="live-context">
      {frame.bowler && <span>Bowling <b>{frame.bowler}</b></span>}
      <span>Run rate <b>{runRate(frame.score.runs, frame.score.balls)}</b></span>
      {frame.partnership!==undefined && <span>Partnership <b>{frame.partnership}</b></span>}
      {match.conditions && needed!==undefined && !frame.complete && <span>Pressure <b>{pressure>=.55 ? "High" : pressure>=.2 ? "Building" : "Low"}</b></span>}
      {needed !== undefined && needed > 0 && !frame.complete && <span>Required <b>{runRate(needed, frame.ballsLeft)}</b></span>}
      {frame.recent && <ol aria-label="Last six deliveries">
        {frame.recent.map((ball, index) => <li key={index} data-ball={ball}
          aria-label={ball === "wide" ? "Wide" : ball === "wicket" ? "Wicket" : ball === 0 ? "Dot ball" : ball === 1 ? "1 run" : `${ball} runs`}>
          {ball === "wide" ? "Wd" : ball === "wicket" ? "W" : ball === 0 ? "•" : ball}
        </li>)}
      </ol>}
    </div>
    <div className="live-match-update">
      <span>{frame.phase}</span>
      <p>{frame.event}</p>
      {needed !== undefined && <p className="live-chase">{needed === 0 ? "Target reached" : frame.complete
        ? `Target ${frame.target}` : `Need ${needed} ${needed === 1 ? "run" : "runs"} from ${frame.ballsLeft} ${frame.ballsLeft === 1 ? "ball" : "balls"}`}</p>}
    </div>
  </section>;
}
