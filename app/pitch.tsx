import type {CSSProperties} from "react";
import {clubColors, type Player} from "../lib/draft";

export function Pitch({players, captain}: {players: readonly (Player | undefined)[]; captain: string}) {
  return <div className="xi-pitch" aria-label="Playing XI batting order">
    <div className="pitch-square" aria-hidden><i /><i /></div>
    <ol>
      {Array.from({length: 11}, (_, position) => {
        const player = players[position];
        return <li key={position} className={player ? "occupied" : ""}
          style={player ? {"--club": clubColors[player.club]} as CSSProperties : undefined}>
          <span className="pitch-slot" title={player?.name}>{position + 1}{player?.id === captain && <b>C</b>}</span>
          {player && <span className="pitch-name">{player.name.split(" ").at(-1)}</span>}
        </li>;
      })}
    </ol>
  </div>;
}
