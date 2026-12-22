import {useEffect, useRef, useState, type PointerEvent, type ReactNode} from "react";
import {ArrowDown, ArrowUp, GripVertical} from "lucide-react";
import type {Player} from "../lib/draft";

type Drag = {from: number; pointer: number; x: number; y: number; active: boolean};

export function PlayerOrder({label, players, details, actions, bands, canMove, onSwap, placement}: {
  label: string;
  players: readonly (Player | undefined)[];
  details: (player: Player, index: number) => ReactNode;
  actions?: (player: Player) => ReactNode;
  bands?: ReadonlyMap<number, string>;
  canMove?: (from: number, to: number) => boolean;
  onSwap: (from: number, to: number) => string | void;
  placement?: {positions: readonly number[]; onPlace: (position: number) => void};
}) {
  const [selected, setSelected] = useState<number>();
  const [dropTarget, setDropTarget] = useState<number>();
  const [announcement, setAnnouncement] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<Drag>(undefined);
  const frame = useRef(0);
  const ignoreClick = useRef(false);
  const current = selected === undefined ? undefined : players[selected];
  const order = players.map(player => player?.id).join(",");
  const canSwap = players.length > 1 && players.some(Boolean) && !placement;
  const placing = Boolean(placement);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    // A slot can be emptied or filled again while it is selected for a swap.
    setSelected(undefined);
    if (placing) setAnnouncement("");
  }, [placing, order]);

  function clearSelection() {
    drag.current = undefined;
    cancelAnimationFrame(frame.current);
    setSelected(undefined);
    setDropTarget(undefined);
  }

  function slotAt(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLDivElement>("[data-order-slot]");
    return row && list.current?.contains(row) ? Number(row.dataset.orderSlot) : undefined;
  }

  function trackDrag() {
    const pending = drag.current;
    const element = list.current;
    if (!pending?.active || !element) return;
    const {x, y} = pending;
    const bounds = element.getBoundingClientRect();
    const top = Math.max(0, bounds.top);
    const bottom = Math.min(window.innerHeight, bounds.bottom);
    const edge = 32;
    if (x >= bounds.left && x <= bounds.right && y >= top && y <= bottom) {
      const step = y < top + edge ? -8 : y > bottom - edge ? 8 : 0;
      if (step && element.scrollHeight > element.clientHeight) element.scrollTop += step;
      if (step && (y < edge || y > window.innerHeight - edge)) window.scrollBy(0, step);
    }
    const target = slotAt(x, y);
    setDropTarget(target === pending.from ? undefined : target);
    frame.current = requestAnimationFrame(trackDrag);
  }

  function distance(event: PointerEvent, pending: Drag) {
    return Math.hypot(event.clientX - pending.x, event.clientY - pending.y);
  }

  function swap(from: number, to: number) {
    const source = players[from];
    const target = players[to];
    if (source && from !== to) {
      const issue = onSwap(from, to);
      setAnnouncement(issue || (target ? `${source.name} swapped with ${target.name}.` : `${source.name} moved to No. ${to + 1}.`));
    }
    clearSelection();
  }

  return <>
    {canSwap && <p className="order-hint">{bands ? "Drag or select two slots to move or swap players."
      : "Drag onto another player or select two to swap."}</p>}
    <ol className={`player-order${bands ? " player-order-batting" : ""}`} ref={list} aria-label={label} tabIndex={0} onKeyDown={(event) => {
      if (event.key === "Escape") {
        if (drag.current?.active) ignoreClick.current = true;
        clearSelection();
      }
    }}>
      {players.map((player, index) => {
        const position = index + 1;
        const band = bands?.get(position);
        const available = Boolean(placement?.positions.includes(position));
        const moveTarget = Boolean(current && selected !== undefined && selected !== index && canMove?.(selected, index));
        const targetBlocked = dropTarget === index && selected !== undefined && canMove?.(selected, index) === false;
        return <li key={index}>
          {band && <div className="order-band">{band}</div>}
          <div className="order-row" data-order-slot={index} data-selected={index === selected}
            data-drop-target={index === dropTarget && !targetBlocked} data-invalid-target={targetBlocked}
            data-available={available || moveTarget}>
            <button type="button" className="order-player"
              aria-description={player ? "Select two positions to swap" : undefined}
              disabled={placement ? !available : !canSwap || (!player && !current)} aria-pressed={player ? index === selected : undefined}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                ignoreClick.current = false;
                if (!player) return;
                drag.current = {from: index, pointer: event.pointerId, x: event.clientX, y: event.clientY, active: false};
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const pending = drag.current;
                if (!pending || pending.pointer !== event.pointerId) return;
                if (!pending.active) {
                  if (distance(event, pending) < 7) return;
                  pending.active = true;
                  setSelected(index);
                  setAnnouncement("");
                  frame.current = requestAnimationFrame(trackDrag);
                }
                pending.x = event.clientX;
                pending.y = event.clientY;
              }}
              onPointerUp={(event) => {
                const pending = drag.current;
                if (!pending || pending.pointer !== event.pointerId) return;
                if (pending.active || distance(event, pending) >= 7) {
                  ignoreClick.current = true;
                  const target = slotAt(event.clientX, event.clientY);
                  if (target !== undefined) swap(pending.from, target);
                  else clearSelection();
                } else drag.current = undefined;
              }}
              onLostPointerCapture={(event) => {
                if (drag.current?.pointer === event.pointerId) clearSelection();
              }}
              onClick={(event) => {
                if (placement) {
                  clearSelection();
                  placement.onPlace(position);
                  return;
                }
                if (ignoreClick.current && event.detail > 0) return;
                setAnnouncement("");
                if (current && selected !== undefined && selected !== index) swap(selected, index);
                else setSelected(current ? undefined : index);
              }}>
              {player && <span className="order-grip" aria-hidden><GripVertical size={14} /></span>}
              <span className="order-position">{position}</span>
              {player ? <span className="order-player-name"><strong>{player.name}</strong><span>{details(player, index)}</span></span>
                : <span className="order-empty">{available ? "Place selected player" : "Open batting slot"}</span>}
            </button>
            {player && actions?.(player)}
            {player && <div className="order-arrows">
              <button type="button" className="icon-action" disabled={Boolean(placement) || index === 0 || canMove?.(index, index - 1) === false}
                aria-label={`Move ${player.name} up`} onClick={() => swap(index, index - 1)}><ArrowUp size={13} /></button>
              <button type="button" className="icon-action" disabled={Boolean(placement) || position === players.length || canMove?.(index, index + 1) === false}
                aria-label={`Move ${player.name} down`} onClick={() => swap(index, index + 1)}><ArrowDown size={13} /></button>
            </div>}
          </div>
        </li>;
      })}
    </ol>
    <p className="order-hint order-announcement" role="status">{announcement}</p>
  </>;
}
