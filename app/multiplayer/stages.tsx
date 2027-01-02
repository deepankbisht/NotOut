"use client";

import {useEffect, useRef, useState} from "react";
import {ArrowRight, Check, Clock3, Dices, LockKeyhole, Trophy} from "lucide-react";
import {battingBands, battingSlotIssue, canBowl, playersById, playsAt, roles, squadsById, type Player} from "../../lib/draft";
import {draftedBy, type RoomView} from "../../lib/multiplayer";
import {Scorecard} from "../results/scorecard";
import {LiveMatch} from "../results/live-match";
import {SquadChangeButtons} from "../squad-changes";
import {PlayerOrder} from "../player-order";
import type {Send} from "./room";

export function TeamList({room}: {room:RoomView}) {
  return <ol className="mp-teams">
    {room.seats.map((seat,index)=>{
      const {ids,name} = seat.lineup;
      const drafted = ids.filter(Boolean).length;
      const active = room.phase === "draft" && index === room.turn;
      const label = room.phase === "lobby" ? seat.ready ? "Ready" : "Waiting"
        : room.phase === "confirm" ? seat.confirmed ? "Confirmed" : "Choosing captain"
        : active ? "Picking" : seat.cpu ? "CPU" : drafted + " / 11";
      return <li key={name} data-active={active}>
        <div className="mp-split"><span><b>{name}</b>{index===room.me && " (you)"}{!index && <small>HOST</small>}</span>
          <span className="mp-status" data-ready={active || label==="Ready" || seat.confirmed}>{label}</span></div>
        {!!drafted && <details><summary>View XI</summary><BattingList ids={ids} captain={seat.lineup.captain}/></details>}
      </li>;
    })}
  </ol>;
}

function BattingList({ids,captain}: {ids:string[];captain?:string}) {
  return <ol className="mp-xi">{ids.map((id,i)=>{
    const p = playersById.get(id);
    return <li key={i}><span>{i+1}</span>{p ? <><b>{p.name}{id===captain && " (C)"}</b>
      <small>{p.club} {p.year} · {p.role}</small></> : <span>Open</span>}</li>;
  })}</ol>;
}

function Timer({room}: {room:RoomView}) {
  const [remaining,setRemaining] = useState(room.seconds as number);
  useEffect(()=>{
    const deadline = performance.now() + room.turnAt + room.seconds * 1000 - room.now;
    const tick = () => setRemaining(Math.max(0,Math.ceil((deadline - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick,500);
    return ()=>clearInterval(timer);
  },[room.turnAt,room.now,room.seconds]);
  return <span className="mp-counter" title="No automatic picks"><Clock3 size={16}/>{remaining ? remaining + "s" : "Extra time"}</span>;
}

export function Draft({room,send}: {room:RoomView;send:Send}) {
  const active = room.seats[room.turn];
  const mine = room.me === room.turn;
  const xi = room.seats[room.me].lineup;
  const squad = room.squad && squadsById.get(room.squad);
  const taken = draftedBy(room.seats);
  const options = room.options ?? {};
  const squadPlayers = squad ? squad.players : [];
  const locked = squadPlayers.flatMap(p => {
    const pick = taken.get(p.person);
    return pick ? [pick] : [];
  });
  const unpicked = squadPlayers.filter(p => !taken.has(p.person));
  const unavailable = unpicked.filter(p => !options[p.id]?.length);
  const roster = unpicked.filter(p => options[p.id]?.length).sort((a,b)=>room.blind ?
    a.name.localeCompare(b.name) : b.rating!.overall-a.rating!.overall);
  const own = xi.ids.filter(Boolean).map(id=>playersById.get(id)!);
  const last = room.lastPick && playersById.get(room.lastPick.id);
  const [filter,setFilter] = useState("All");
  const draft = useRef<HTMLElement>(null);
  const viewXI = useRef<HTMLAnchorElement>(null);
  const backToDraft = useRef<HTMLButtonElement>(null);

  // Move keyboard focus with the viewport, without adding a history entry per pick.
  function jumpTo(control: HTMLElement | null) {
    control?.focus({preventScroll:true});
    control?.closest("section")?.scrollIntoView({block:"start",behavior:"instant"});
  }

  useEffect(()=>{
    setFilter("All");
    if (mine && !room.squad && (draft.current?.getBoundingClientRect().top ?? 0) < 0) {
      draft.current?.scrollIntoView({block:"start"});
    }
  },[mine,room.squad]);
  return <div className="mp-columns">
    <section ref={draft} className="mp-card mp-draft">
      <div className="mp-split mp-turn">
        <div><p className="eyebrow">Pick {active.lineup.ids.filter(Boolean).length + 1} / 11</p>
          <h2 aria-live="polite">{mine ? "Your turn" : active.lineup.name + " is picking"}</h2></div>
        <div className="mp-turn-tools">
          <Timer room={room} />
          <a className="quiet" ref={viewXI} href="#my-room-xi" onClick={event=>{
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            jumpTo(backToDraft.current);
          }}>View my XI</a>
        </div>
      </div>
      {last && room.lastPick && <p className="mp-note" role="status">Last pick · {room.seats[room.lastPick.team].lineup.name} took {last.name} ({last.club} {last.year}) at No. {room.lastPick.position}</p>}
      {!squad ? <div className="mp-roll">
        <Dices size={46} strokeWidth={1.4}/>
        {mine ? <><h3>Draw your next IPL squad</h3>
          <p>Once picked, a cricketer is unavailable to everyone else across all teams and seasons.</p>
          <button className="primary" onClick={()=>send("roll")}>Roll squad <ArrowRight size={17}/></button></>
          : <><h3>Waiting for the roll</h3><p>The squad will appear here when {active.lineup.name} rolls.</p></>}
      </div> : <>
        <div className="mp-split mp-franchise"><div><p className="eyebrow">{squad.year} IPL · {roster.length} available</p>
          <h3>{squad.club}</h3></div>
        </div>
        {locked.length > 0 && <section className="mp-locked" aria-label="Already drafted">
          <p className="mp-note"><LockKeyhole size={14} aria-hidden="true"/>Already drafted</p>
          {locked.map(({player, team}) => <p key={player.person}>
            <strong>{player.name}</strong> · {team} ({player.club} {player.year})
          </p>)}
        </section>}
        {mine && <SquadChangeButtons squad={squad} left={active.rerolls} available={room.changes}
          onChange={change=>send("reroll",{change})}/>}
        <p className="mp-note">{mine ? "Tap a batting slot to lock that player." : "Watching the active team’s choices."} {room.blind && "Ratings are hidden."}</p>
        <div className="segments" role="group" aria-label="Filter by role">
          {["All", ...roles].map(role=><button key={role} aria-pressed={filter===role}
            disabled={role!=="All" && !roster.some(p=>p.role===role)} onClick={()=>setFilter(role)}>{role}</button>)}
        </div>
        <ul className="mp-roster">{roster.filter(p=>filter==="All" || p.role===filter).map(p=>
          <li key={p.id}>
            <div><b>{p.name}</b><span>{p.role} {p.overseas && " · Overseas"}{canBowl(p) && " · Can bowl"}</span>
              {!room.blind && <small>{p.matches} {p.matches===1 ? "match" : "matches"} · {p.runs} {p.runs===1 ? "run" : "runs"} · {p.wickets} {p.wickets===1 ? "wkt" : "wkts"}</small>}</div>
            {!room.blind && <strong className="mp-rating" aria-label={"Rating " + p.rating!.overall}>{p.rating!.overall}</strong>}
            {mine && <div className="mp-positions">{options[p.id].map(position =>
              <button className="outline" key={position} aria-label={"Pick "+p.name+" at No. "+position}
                onClick={()=>send("pick",{id:p.id,position})}>{position}</button>)}</div>}
          </li>)}</ul>
        {unavailable.length > 0 && <details className="mp-locked"><summary>Unavailable players ({unavailable.length})</summary>
          {unavailable.map(p=><p key={p.id}>{p.name} · {!p.matches ? "Did not play" : "No valid place in this draft"}</p>)}</details>}
      </>}
    </section>
    <aside className="mp-side">
      <section className="mp-card" id="my-room-xi">
        <div className="mp-split"><h2>Your XI</h2><b>{own.length} / 11</b></div>
        <button className="quiet mp-return" ref={backToDraft} onClick={()=>jumpTo(viewXI.current)}>Back to draft</button>
        <p className="mp-note">{own.filter(p=>p.role==="WK").length} WK · {own.filter(canBowl).length} bowling options · {own.filter(p=>p.overseas).length}/4 overseas</p>
        {xi.formation && <p className="mp-note">{Object.entries(xi.formation).map(([role,n])=>n+" "+role).join(" · ")}</p>}
        <BattingList ids={xi.ids}/>
      </section>
      <section className="mp-card"><h2>Turn order</h2><TeamList room={room}/></section>
    </aside>
  </div>;
}

export function LockXI({room,send}: {room:RoomView;send:Send}) {
  const self = room.seats[room.me];
  const [captain,setCaptain] = useState("");
  const [keeper,setKeeper] = useState(self.lineup.keeper);
  const [ids,setIds] = useState(self.lineup.ids);
  const [bowling,setBowling] = useState(self.lineup.bowlingOrder!);
  const [rotation,setRotation] = useState(false);
  const xi = ids.map(id=>playersById.get(id)!);
  function swap(from:number,to:number) {
    const next = (rotation ? bowling : ids).slice();
    [next[from],next[to]] = [next[to],next[from]];
    if (rotation) return setBowling(next);
    const invalid = next.findIndex((id, i) => !playsAt(playersById.get(id)!, i + 1));
    if (invalid >= 0) return battingSlotIssue(playersById.get(next[invalid])!, invalid + 1);
    setIds(next);
  }
  return <div className="mp-columns">
    <section className="mp-card">
      <h2>{self.lineup.name}</h2>
      {self.confirmed ? <><p role="status" className="mp-note"><Check size={17}/> XI confirmed. Waiting for the other captains.</p>
        <BattingList ids={self.lineup.ids} captain={self.lineup.captain}/></> : <>
        <div className="mp-form-row">
          <label className="mp-field">Captain<select value={captain} onChange={e=>setCaptain(e.target.value)}>
            <option value="">Choose captain</option>{xi.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="mp-field">Wicketkeeper<select value={keeper} onChange={e=>setKeeper(e.target.value)}>
            {xi.filter(p=>p.role==="WK").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>
        <div className="segments"><button aria-pressed={!rotation} onClick={()=>setRotation(false)}>Batting order</button>
          <button aria-pressed={rotation} onClick={()=>setRotation(true)}>Bowling order</button></div>
        {rotation && <p className="mp-note">The first five bowl four overs each.</p>}
        <PlayerOrder key={String(rotation)} label={rotation ? "Bowling order" : "Batting order"}
          players={rotation ? bowling.map(id=>playersById.get(id)!) : xi} bands={rotation ? undefined : battingBands}
          details={(p:Player)=>p.role+" · "+p.club+" "+p.year} onSwap={swap}
          canMove={(a,b)=>rotation || playsAt(xi[a],b+1) && playsAt(xi[b],a+1)}/>
        <button className="primary mp-cta" disabled={!captain} onClick={()=>send("confirm",{captain,keeper,ids,bowlingOrder:bowling})}>
          Confirm XI <Check size={18}/></button>
      </>}
    </section>
    <section className="mp-card"><h2>Team confirmations</h2><TeamList room={room}/></section>
  </div>;
}

export function RoomResults({room}: {room:RoomView}) {
  const final = room.fixtures.at(-1)!;
  const [selected,setSelected] = useState(room.fixtures.length-1);
  const [replay,setReplay] = useState(false);
  const [fast,setFast] = useState(false);
  const target = useRef<HTMLElement>(null);
  const fixture = room.fixtures[selected];
  const match = fixture.result.matches[0];
  const champion = room.seats[final.winner].lineup.name;
  const wins = room.fixtures.filter(f=>f.winner===room.me).length;
  function showFixture(index: number) {
    setReplay(false);
    setSelected(index);
    target.current?.scrollIntoView({block:"start",behavior:"instant"});
  }
  return <>
    <div className="mp-winner"><Trophy size={38}/><div><p className="eyebrow">{room.me===final.winner ? "You won the cup" : "Champions"}</p>
      <h2>{champion}</h2></div><a className="outline" href="/multiplayer">New room</a></div>
    {room.size > 2 && <section className="mp-card">
      <div className="mp-split"><h2>Knockout bracket</h2>
        <button className="quiet" onClick={()=>showFixture(room.fixtures.length-1)}>View final</button>
      </div>
      <p><b>{room.seats[room.me].lineup.name}</b> · {wins} {wins===1 ? "win" : "wins"} · {room.me===final.winner ? "Champions" :
        "Eliminated in the " + room.fixtures.find(f=>(f.home===room.me || f.away===room.me) && f.winner!==room.me)?.round}</p>
      <p className="mp-note">Choose a match to open its scorecard. Your team is marked with a dot.</p>
      <div className="mp-bracket">{Array.from(new Set(room.fixtures.map(f=>f.round))).map(round=>
        <div key={round}><h3>{round}</h3>
          {room.fixtures.map((f,i)=>f.round === round && <button key={i} aria-pressed={selected===i}
            onClick={()=>showFixture(i)}>
            {[f.home,f.away].map((team,j)=>{
              const innings = j ? f.result.matches[0].theirs : f.result.matches[0].ours;
              return <span key={team} data-won={f.winner===team}><span>{team===room.me && "● "}{room.seats[team].lineup.name}</span>
                <b>{innings.runs}/{innings.wickets}</b></span>;
            })}
          </button>)}
        </div>)}</div>
    </section>}
    <section ref={target} className="mp-card mp-match">
      <div className="mp-split"><h2>{fixture.round}</h2>
        <div className="segments">{replay ? <>
          <button aria-pressed={!fast} onClick={()=>setFast(false)}>Normal</button>
          <button aria-pressed={fast} onClick={()=>setFast(true)}>Ultra fast</button>
        </> : <button className="outline" onClick={()=>setReplay(true)}>Replay match</button>}</div></div>
      {replay ? <LiveMatch match={match} team={fixture.result.name} stage={fixture.round} strength={null} tempo={fast ? 30 : 185}
        ultraFast={fast} onProgress={()=>{}} onComplete={()=>setReplay(false)}/> :
        <Scorecard key={selected} result={fixture.result} match={match}
          fixture={{number:selected+1,winner:room.seats[fixture.winner].lineup.name}}/>}
    </section>
  </>;
}
