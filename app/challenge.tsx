import {useState} from "react";
import {Swords} from "lucide-react";
import {bowlingPlans} from "../lib/bowling-plan";
import {playersById, seasonXI, squads, type Formation, type Lineup} from "../lib/draft";
import {challengeLink} from "../lib/lineup-link";
import {lineupRating} from "../lib/ratings";
import {teamScale} from "../lib/rules";
import {ShareButton} from "./share";

export function ChallengeButton({lineup}: {lineup: Lineup}) {
  const path = challengeLink(lineup);
  return <ShareButton key={path} kind="challenge" path={path} />;
}

const years = [...new Set(squads.map(squad => squad.year))].sort((a, b) => b - a);

export function SeasonPicker({replace, onPick, formation}: {
  replace: boolean; onPick: (lineup: Lineup) => void; formation?: Formation;
}) {
  const [year, setYear] = useState<number>();
  const xi = year && seasonXI(year, formation);
  return <div className="season-picker">
    <label>Or play with a Season XI
      <select value={year ?? ""} onChange={e => setYear(Number(e.target.value) || undefined)}>
        <option value="">Choose season</option>
        {years.map(value => <option key={value} value={value}>IPL {value}</option>)}
      </select>
    </label>
    {year && !xi && <p role="status">This season can’t fill that formation. Choose another year or change your mix.</p>}
    {xi && <button className="outline" onClick={() => onPick(xi)}>
      {replace ? "Replace my XI with " : "Use "}{year} XI
    </button>}
    {xi && <p>{playersById.get(xi.captain)?.name} (C) · {(teamScale * lineupRating(xi)).toFixed(1)} strength</p>}
  </div>;
}

export function RivalPreview({rival, leave}: {rival: Lineup; leave: () => void}) {
  return <section className="panel shared-xi rival-preview" aria-label="Challenge opponent">
    <div>
      <span className="rival-kicker"><Swords size={16} /> T20 • Unranked</span>
      <h2>{rival.name}</h2>
      <p>{playersById.get(rival.captain)?.name} (C) · {playersById.get(rival.keeper)?.name} (WK) · {bowlingPlans[rival.bowlingPlan ?? "balanced"].label}</p>
      <details><summary>Scout the XI</summary>
        <ol>{rival.ids.map((id) => {
          const p = playersById.get(id)!;
          const slot = (rival.bowlingOrder?.indexOf(id) ?? -1) + 1;
          return <li key={id}>{p.name} · {p.club} {p.year}{slot > 0 && slot <= 5 && <b> · Bowler {slot}</b>}</li>;
        })}</ol>
      </details>
    </div>
    <div className="rival-strength"><strong>{(lineupRating(rival) * teamScale).toFixed(1)}</strong>XI strength</div>
    <button className="outline" onClick={leave}>Leave challenge</button>
  </section>;
}
