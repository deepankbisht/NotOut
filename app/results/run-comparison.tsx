import {useState} from "react";
import {ChartLine, ChevronDown} from "lucide-react";
import {formatOvers, overScores} from "../../lib/match-playback";
import type {Match} from "../../lib/simulation";

type Props = {team: string; match: Match};

export function RunComparison(props: Props) {
  const [open, setOpen] = useState(false);
  return <details className="run-comparison" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><ChartLine size={16} /> Compare runs by over <ChevronDown size={16} /></summary>
    {open && <Chart {...props} />}
  </details>;
}

function Chart({team, match}: Props) {
  const innings = [overScores(match.ours), overScores(match.theirs)];
  const names = [team, match.opponent];
  const last = Math.max(...innings.map((scores) => scores.length));
  const [over, setOver] = useState(last);
  const ceiling = Math.max(50, Math.ceil(Math.max(match.ours.runs, match.theirs.runs) / 50) * 50);
  const x = (balls: number) => 600 * balls / (6 * last);
  const y = (runs: number) => 150 * (1 - runs / ceiling);
  const selected = innings.map((scores) => scores[Math.min(over, scores.length) - 1]);
  const labels = selected.map(({runs, wickets, balls}, i) =>
    `${names[i]} · ${runs}${wickets === null ? "" : "/" + wickets} (${formatOvers(balls)} ov)${over > innings[i].length ? " · Final" : ""}`);
  return <figure>
    <figcaption>{labels.map((text, i) => <span key={i}>{text}</span>)}</figcaption>
    <div className="run-plot">
      <div aria-hidden><span>{ceiling}</span><span>{ceiling / 2}</span><span>0</span></div>
      <svg viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0H600 M0 75H600 M0 150H600" stroke="var(--line)" />
        <path d={`M${x(over * 6)} 0v150`} stroke="var(--muted)" strokeDasharray="3 4" />
        {innings.map((scores, i) => <g key={i} fill="none" stroke={i ? "var(--opponent)" : "var(--accent)"}>
          <polyline points={"0,150 " + scores.map((s) => `${x(s.balls)},${y(s.runs)}`).join(" ")}
            strokeWidth="2.5" strokeDasharray={i ? "6 4" : undefined} vectorEffect="non-scaling-stroke" />
          <circle cx={x(selected[i].balls)} cy={y(selected[i].runs)} r="5" fill="var(--surface)" strokeWidth="3" />
        </g>)}
      </svg>
    </div>
    <label>Over {over} of {last}
      <input type="range" min="1" max={last} value={over} aria-label="Compare at over"
        aria-valuetext={`Over ${over}. ${labels.join(". ")}`} onChange={(e) => setOver(e.target.valueAsNumber)} />
    </label>
  </figure>;
}
