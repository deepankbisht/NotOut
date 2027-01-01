import {CalendarDays, Shuffle} from "lucide-react";
import {useId} from "react";
import type {Squad} from "../lib/draft";
import type {SquadChange, SquadChanges} from "../lib/multiplayer";

export function SquadChangeButtons({squad, left, available, onChange}: {
  squad: Squad; left: number; available?: SquadChanges; onChange: (change: SquadChange) => void;
}) {
  const id = useId();
  const team = available?.team !== false;
  const year = available?.year !== false;
  return <div className="squad-changes" role="group" aria-label="Change squad">
    <p role="status">{left} {left === 1 ? "change" : "changes"} left for your XI</p>
    <div>
      <button type="button" className="outline" aria-describedby={id+"-team"} disabled={!left || !team} onClick={()=>onChange("team")}>
        <Shuffle size={15}/> Change team
      </button>
      <small id={id+"-team"}>{left && !team ? "No eligible team" : "Keep " + squad.year}</small>
    </div>
    <div>
      <button type="button" className="outline" aria-describedby={id+"-year"} disabled={!left || !year} onClick={()=>onChange("year")}>
        <CalendarDays size={15}/> Change year
      </button>
      <small id={id+"-year"}>{left && !year ? "No eligible year" : "Keep " + squad.short}</small>
    </div>
  </div>;
}
