"use client";

import {useEffect, useRef, useState, type FormEvent} from "react";
import {ArrowRight, Check, Clock3, Copy, LockKeyhole, Swords, Trophy, UsersRound} from "lucide-react";
import {type RoomView, roomSizes, turnSeconds, validRoomCode} from "../../lib/multiplayer";
import type {Formation} from "../../lib/draft";
import {bowlingPlans, type BowlingPlan} from "../../lib/bowling-plan";
import {FormationPicker} from "../formation-picker";
import {useShareLink} from "../share";
import {Draft, LockXI, RoomResults, TeamList} from "./stages";

export type Send = (action: string, data?: Record<string, unknown>) => void;
type Reply = {room?: RoomView; error?: string; left?: boolean; unchanged?: boolean; locked?: boolean};
const pathFor = (code: string) => "/multiplayer?room=" + encodeURIComponent(code);
const lastRoom = "notout-last-room";

export function Multiplayer({initialCode,invalidInvite}: {initialCode: string;invalidInvite: boolean}) {
  const [room,setRoom] = useState<RoomView>();
  const current = useRef<RoomView | undefined>(undefined);
  const [pending,setPending] = useState(false);
  const [loading,setLoading] = useState(!!initialCode);
  const [message,setMessage] = useState(invalidInvite ? "Enter a seven-character room code." : "");
  const [offline,setOffline] = useState(false);
  const [last,setLast] = useState("");
  const posting = useRef(false);
  const code = room?.code ?? initialCode;
  const finished = room?.phase === "finished";

  function accept(next: RoomView) {
    if (current.current?.code === next.code && current.current.revision > next.revision) return;
    if (current.current?.phase !== next.phase) window.scrollTo({top:0,behavior:"instant"});
    current.current = next;
    setRoom(next);
    try { sessionStorage.setItem(lastRoom,next.code); } catch {}
  }

  useEffect(() => {
    try { setLast(sessionStorage.getItem(lastRoom) ?? ""); } catch {}
  },[]);

  useEffect(() => {
    if (!code || finished) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let reading = false;
    let active: AbortController | undefined;
    async function poll() {
      if (stopped || reading) return;
      clearTimeout(timer);
      if (document.hidden || posting.current) {
        timer = setTimeout(poll, 1200);
        return;
      }
      reading = true;
      active = new AbortController();
      const deadline = setTimeout(() => active?.abort(), 9000);
      try {
        const revision = current.current?.revision;
        const response = await fetch("/api/rooms?code=" + encodeURIComponent(code) + "&since=" + (revision ?? ""),
          {cache:"no-store",signal:active.signal});
        const data: Reply = await response.json();
        if (stopped || posting.current || current.current?.revision !== revision) return;
        if (response.status >= 500 || response.status === 429) throw new Error();
        setOffline(false);
        if (data.room) accept(data.room);
        else if (data.error) {
          if (response.status !== 403 || current.current) setMessage(data.error);
          if (data.locked) setMessage("This room needs a password.");
          if (current.current) {
            current.current = undefined;
            setRoom(undefined);
          }
          stopped = true;
        }
      } catch {
        if (!stopped) setOffline(true);
      } finally {
        clearTimeout(deadline);
        reading = false;
        if (!stopped) timer = setTimeout(poll, 1400);
        setLoading(false);
      }
    }
    void poll();
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      active?.abort();
      document.removeEventListener("visibilitychange",poll);
      window.removeEventListener("online",poll);
    };
  },[code,finished,!!room]);

  async function send(action: string, data: Record<string, unknown> = {}) {
    if (posting.current) return;
    posting.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/rooms", {method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code:room?.code,revision:room?.revision,...data,action}),signal:AbortSignal.timeout(25000)});
      const result: Reply = await response.json();
      if (result.error) setMessage(result.error);
      if (result.left) {
        try { sessionStorage.removeItem(lastRoom); } catch {}
        window.location.replace("/multiplayer");
      }
      if (result.room) {
        accept(result.room);
        if (!room) window.history.replaceState(null,"",pathFor(result.room.code));
        setOffline(false);
      }
    } catch {
      setMessage("Connection interrupted. Check the current room before trying again.");
    } finally {
      setPending(false);
      posting.current = false;
    }
  }

  const title = !room ? "Multiplayer" : room.phase === "lobby" ? "Room lobby" : room.phase === "draft"
    ? "Live draft" : room.phase === "confirm" ? "Lock your XI" : room.size === 2 ? "IPL Final" : "Full Cup";
  return <main className="shell mp">
    <header className="mp-head">
      <div><p className="eyebrow"><span className="mp-dot" /> {room ? (room.size === 2 ? "IPL Final" : room.size + "-team cup") + " / " + (room.blind ? "Blind" : "Classic") : "IPL 2008–2026 / Play with friends"}</p>
        <h1>{title}</h1></div>
      {room ? <div className="mp-meta"><b>Room {room.code}</b><span>Closes at {new Date(room.expires).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span></div>
        : <p>Take turns picking your XI. Once someone claims a cricketer, every season of that player is off the board.</p>}
    </header>
    {message && <div role="alert" className="mp-alert">{message}<button className="quiet" onClick={() => setMessage("")}>Dismiss</button></div>}
    {offline && <p role="status" className="mp-alert">Reconnecting to the room…</p>}
    <div aria-busy={pending} inert={pending}>
      {loading ? <p role="status">Opening room…</p> : !room ? <Setup initialCode={initialCode} last={last} send={send}
        startJoining={!!initialCode || invalidInvite} clearMessage={()=>setMessage("")}/> :
        room.phase === "lobby" ? <Lobby key={room.seats[room.me].setupRevision} room={room} send={send} /> :
        room.phase === "draft" ? <Draft room={room} send={send} /> :
        room.phase === "confirm" ? <LockXI room={room} send={send} /> :
        <RoomResults room={room} />}
    </div>
  </main>;
}

function Setup({initialCode,last,send,startJoining,clearMessage}: {
  initialCode:string;last:string;send:Send;startJoining:boolean;clearMessage:()=>void;
}) {
  const [join,setJoin] = useState(startJoining);
  const [code,setCode] = useState(initialCode);
  const [name,setName] = useState("");
  const [password,setPassword] = useState("");
  const [cup,setCup] = useState(false);
  const [cupSize,setCupSize] = useState(4);
  const [seconds,setSeconds] = useState(30);
  const [blind,setBlind] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (join) send("join",{code,name,password});
    else send("create",{name,password,size:cup ? cupSize : 2,seconds,blind});
  }
  return <div className="mp-columns mp-setup">
    <form className="mp-card" onSubmit={submit}>
      <div className="segments mp-tabs">{["Create room","Join with code"].map((text,i) =>
        <button type="button" key={text} aria-pressed={join === !!i} onClick={()=> {
          if (join !== !!i) {setJoin(!!i);setPassword("");clearMessage();}
        }}>{text}</button>)}</div>
      {join ? <label className="mp-field">Room code<input placeholder="7 characters" required maxLength={32}
        autoComplete="off" value={code} onChange={e=>setCode(e.target.value.toUpperCase().trim())} /></label> :
        <div className="mp-formats">
          {["IPL Final","Full Cup"].map((format,i) => <button type="button" key={format} aria-pressed={cup === !!i}
            onClick={()=>setCup(!!i)}>
            {i ? <Trophy size={25}/> : <Swords size={25}/>}<strong>{format}</strong>
            <span>{i ? "4, 8 or 16 teams · Knockout" : "2 friends · One T20"}</span>
          </button>)}
        </div>}
      <div className="mp-form-row">
        <label className="mp-field">Team name<input autoComplete="off" placeholder="Your XI" maxLength={24} required value={name} onChange={e=>setName(e.target.value)}/></label>
        <label className="mp-field">Room password<input placeholder={join ? "If required" : "Optional"} type="password" autoComplete="new-password"
          minLength={4} maxLength={64} value={password} onChange={e=>setPassword(e.target.value)} /></label>
      </div>
      {!join && <>
        {cup && <div className="mp-pair"><span>Teams</span><div className="segments">{roomSizes.slice(1).map(n =>
          <button key={n} type="button" aria-pressed={cupSize===n} onClick={()=>setCupSize(n)}>{n}</button>)}</div></div>}
        <div className="mp-pair"><span>Player ratings</span><div className="segments">
          <button type="button" aria-pressed={!blind} onClick={()=>setBlind(false)}>Classic</button>
          <button type="button" aria-pressed={blind} onClick={()=>setBlind(true)}>Blind</button>
        </div></div>
        <p className="mp-note">{blind ? "Season stats and ratings stay hidden until the results." : "See each player’s rating and season stats as you draft."}</p>
        <div className="mp-pair"><span>Turn timer</span><div className="segments">{turnSeconds.map(n =>
          <button key={n} type="button" aria-pressed={seconds===n} onClick={()=>setSeconds(n)}>{n}s</button>)}</div></div>
        <p className="mp-note">A guide only. No automatic picks or skipped turns.</p>
      </>}
      <button className="primary mp-cta" type="submit">{join ? "Join room" : "Create multiplayer room"}<ArrowRight size={18}/></button>
      {last && validRoomCode.test(last) && last !== initialCode && <a className="quiet" href={pathFor(last)}>Return to room {last}</a>}
    </form>
    <aside className="mp-guide">
      <div className="mp-photo"><span>NOTOUT / LIVE</span><strong>One player.<br/>One team.</strong></div>
      <ol>
        <li><b>Invite your friends</b>Share a code or link. Two people can start a cup, with CPU teams filling the other places.</li>
        <li><b>Draft in turns</b>Choose your formation, roll an IPL squad and pick one player. You have three re-rolls.</li>
        <li><b>Play for the trophy</b>Confirm your captain and XI. Everyone gets the same bracket and full scorecards.</li>
      </ol>
      <p className="mp-note"><Clock3 size={15}/> Rooms last four hours. Matches are unranked.</p>
    </aside>
  </div>;
}

function Invite({code}: {code:string}) {
  const share = useShareLink();
  const [link,setLink] = useState("");
  const [copied,setCopied] = useState(false);
  const [manual,setManual] = useState(false);
  useEffect(()=>{
    let active = true;
    void share(pathFor(code)).then(url=>{if(active && url) setLink(url);});
    return ()=>{active=false;};
  },[code,share]);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch {
      document.querySelector<HTMLInputElement>("#mp-invite")?.select();
      setManual(true);
    }
  }
  return <div className="mp-invite"><p className="eyebrow">Room code</p>
    <div className="mp-split"><strong>{code}</strong><button className="outline" onClick={copy} disabled={!link}>
      {copied ? <Check size={16}/> : <Copy size={16}/>}{copied ? "Copied" : "Copy invite"}</button></div>
    <input id="mp-invite" aria-label="Invite link" readOnly value={link} placeholder="Share the room code" onFocus={e=>e.target.select()}/>
    {manual && <p role="status" className="mp-note">Copy the selected link or send the room code.</p>}
  </div>;
}

function Lobby({room,send}: {room:RoomView;send:Send}) {
  const self = room.seats[room.me];
  const [formation,setFormation] = useState<Formation|undefined>(self.lineup.formation);
  const [plan,setPlan] = useState<BowlingPlan>(self.lineup.bowlingPlan ?? "balanced");
  const start = room.seats.length >= 2 && room.seats.every(s=>s.ready);
  return <div className="mp-columns">
    <section className="mp-card">
      <Invite code={room.code}/>
      <p className="mp-note">{room.locked && <><LockKeyhole size={14}/> Password required · </>}{room.seconds}s timer · {room.size === 2 ? "Two human teams" : "CPU teams fill empty places"}</p>
      <h2>{self.lineup.name}</h2>
      {self.ready ? <p className="mp-note">Ready · {bowlingPlans[self.lineup.bowlingPlan!].label} bowling</p> : <>
        <FormationPicker players={[]} formation={formation} onApply={value=>{setFormation(value);return undefined;}}/>
        <h3>Bowling plan</h3>
        <div className="segments">{(Object.keys(bowlingPlans) as BowlingPlan[]).map(key=>
          <button key={key} aria-pressed={plan===key} onClick={()=>setPlan(key)}>{bowlingPlans[key].label}</button>)}</div>
        <p className="mp-note">{bowlingPlans[plan].detail}</p>
      </>}
      <button className={self.ready ? "outline mp-cta" : "primary mp-cta"}
        onClick={()=>self.ready ? send("unready") : send("ready",{formation,plan})}>{self.ready ? "Edit setup" : "Mark ready"}</button>
    </section>
    <section className="mp-card">
      <div className="mp-split"><h2>Teams</h2><span className="mp-counter"><UsersRound size={17}/> {room.seats.length} / {room.size}</span></div>
      <TeamList room={room}/>
      <p className="mp-note">{room.seats.length === 1 ? "Invite one more person to start." : !start ? "Waiting for every team to mark ready." :
        room.me ? "Waiting for the host to start." : "All teams ready."}</p>
      {room.me === 0 && <button className="primary mp-cta" disabled={!start} onClick={()=>send("start")}>Start draft <ArrowRight size={17}/></button>}
      <button className="quiet" onClick={()=>send("leave")}>Leave room</button>
    </section>
  </div>;
}
