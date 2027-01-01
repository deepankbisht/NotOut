import type {RoomView, SquadChange} from "../lib/multiplayer";
import {Swords} from "lucide-react";
import {bowlingPlans} from "../lib/bowling-plan";
import {playersById, type Formation, type Lineup} from "../lib/draft";
import {challengeLink} from "../lib/lineup-link";
import {lineupRating} from "../lib/ratings";
import {teamScale} from "../lib/rules";
import {ShareButton} from "./share";

export function ChallengeButton({lineup}: {lineup: Lineup}) {
  const path = challengeLink(lineup);
  return <ShareButton key={path} kind="challenge" path={path} />;
}

// Both sides roll on the server. Only the finished XI and tactics go in the invite.
export async function requestFriendDraft(room: RoomView | undefined, formation: Formation | undefined,
  action: "roll" | "reroll" | "pick", data: {change?: SquadChange; id?: string; position?: number}, signal: AbortSignal) {
  const body = room ? {action, code:room.code, revision:room.revision, ...data} : {action:"beginChallenge",formation};
  const response = await fetch("/api/rooms", {method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body), signal:AbortSignal.any([signal, AbortSignal.timeout(15000)])});
  const result: {room?: RoomView; error?: string} = await response.json();
  // An interrupted request may already have succeeded. A stale retry returns
  // the saved state so that no second change or pick is made.
  if (result.room && (response.ok || response.status === 409)) return result.room;
  if (response.status === 404 || response.status === 410) throw new Error("Your draft expired. Restart your XI to roll again.");
  throw new Error(result.error || "Couldn't reach your draft. Try again.");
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
