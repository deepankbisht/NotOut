import {useEffect, useMemo, useState, type ReactNode} from "react";
import {formatOvers, matchPlayback, nextOverStep} from "../../lib/match-playback";
import type {Match} from "../../lib/simulation";

export function LiveMatch({match, stage, team, tempo, ultraFast, strength, onComplete}: {
  match: Match;
  stage: string;
  team: string;
  tempo: number;
  ultraFast: boolean;
  strength: ReactNode;
  onComplete: () => void;
}) {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const frames = useMemo(() => matchPlayback(match), [match]);
  const frame = frames[step];
  const last = step === frames.length - 1;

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

  return <section className="panel live-match" aria-label="Match in progress">
    <div className="live-match-heading">
      <div className="live-match-stage"><strong>{stage}</strong>{strength}</div>
      <div className="live-match-actions">
        <button type="button" className="quiet" onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button>
        <button type="button" className="quiet" onClick={onComplete}>Skip to score</button>
      </div>
    </div>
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
    <div className="live-match-update">
      <span>{frame.phase}</span>
      <p>{frame.event}</p>
      {needed !== undefined && <p className="live-chase">{needed === 0 ? "Target reached" : frame.complete
        ? `Target ${frame.target}` : `Need ${needed} ${needed === 1 ? "run" : "runs"} from ${frame.ballsLeft} ${frame.ballsLeft === 1 ? "ball" : "balls"}`}</p>}
    </div>
  </section>;
}
