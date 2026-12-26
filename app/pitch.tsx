import type {CSSProperties} from "react";
import {clubColors, type Player} from "../lib/draft";

export function Pitch({players, captain, placement, filter}: {
  players: readonly (Player | undefined)[];
  captain: string;
  placement?: {name: string; positions: readonly number[]; onPlace: (position: number) => void};
  filter?: {position: number; onChange: (position: number) => void};
}) {
  return <div className="xi-pitch" role="group" aria-label="Playing XI batting order">
    <div className="lineup-map-heading" aria-hidden="true"><span>BATTING CARD</span><span>01 / 11</span></div>
    <ol>
      {Array.from({length: 11}, (_, position) => {
        const player = players[position];
        return <li key={position} className={player ? "occupied" : ""}
          style={player ? {"--club": clubColors[player.club]} as CSSProperties : undefined}>
          {placement?.positions.includes(position + 1)
            ? <button type="button" className="pitch-slot" aria-label={`Bat ${placement.name} at No. ${position + 1}`}
              onClick={() => placement.onPlace(position + 1)}>{position + 1}</button>
            : !player && !placement && filter
            ? <button type="button" className="pitch-slot pitch-filter" aria-label={`Find players for No. ${position + 1}`}
              aria-pressed={filter.position === position + 1}
              onClick={() => filter.onChange(filter.position === position + 1 ? 0 : position + 1)}>{position + 1}</button>
            : <span className="pitch-slot" title={player?.name}>{position + 1}{player?.id === captain && <b>C</b>}</span>}
          <span className="pitch-name"><strong>{player ? player.name : "Open place"}</strong><small>{player ? `${player.club} / ${player.year}` : "Choose a player"}</small></span>
        </li>;
      })}
    </ol>
  </div>;
}
