"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect, useRef, useState, type CSSProperties} from "react";
import {
  ArrowDown, ArrowUp, CalendarDays, Check, ChevronsUpDown, Clock3, Dices, Flag, Globe2,
  ListOrdered, Plus, RotateCcw, Shield, Sparkles, Target, Trophy, Undo2, X, Zap,
} from "lucide-react";
import {
  budget, canBowl, clubColors, completeDraft, draftStorageKey, maxOverseas, pickIssue, playersById, rerollLimit,
  roleNames, roles, rollDeck, squads, squadsById, validateLineup,
  type Lineup, type Mode, type Player, type Role,
} from "../lib/draft";
import type {RunResult} from "../lib/simulation";
import {playerRatings} from "../lib/ratings";
import {leagueMatches, playerScale, qualifyingWins} from "../lib/rules";
import {rememberRun} from "./results/run-storage";
import {Pitch} from "./pitch";

type Challenge = {day: string; closesAt: number};
type DraftState = {lineup: Lineup; draw: number; revealed: boolean};
const blank: Lineup = {ids: [], captain: "", keeper: "", name: "My IPL XI"};
const initials = (name: string) => name.split(" ").slice(0, 2).map((part) => part[0]).join("");
const headings: Record<Mode, string> = {solo: "Solo draft", daily: "Daily draft", practice: "Free draft"};

function newDraft(mode: Mode, day: string, seed = ""): DraftState {
  return {
    lineup: {...blank, draft: mode === "practice" ? undefined : {seed: mode === "daily" ? day : seed, picks: []}},
    draw: 0,
    revealed: mode === "practice",
  };
}

function readDraft(mode: Mode, day: string) {
  try {
    const raw = localStorage.getItem(draftStorageKey(mode, day));
    const saved = raw ? JSON.parse(raw) as DraftState : null;
    if (saved && Number.isInteger(saved.draw) && Array.isArray(saved.lineup.ids)
      && saved.lineup.ids.every((id) => playersById.has(id))) return saved;
    const previous = mode === "practice" && localStorage.getItem("cricket-draft:practice:open");
    if (previous) {
      const lineup = JSON.parse(previous) as Lineup;
      if (Array.isArray(lineup.ids) && lineup.ids.every((id) => playersById.has(id))) {
        return {...newDraft(mode, day), lineup};
      }
    }
  } catch {
    // The draft remains playable when browser storage is unavailable.
  }
  return newDraft(mode, day);
}

function Countdown({until}: {until: number}) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const pad = (value: number) => String(value).padStart(2, "0");
  const seconds = remaining ?? 0;
  return <span className="countdown-value">{remaining === null ? "—" :
    `${pad(Math.floor(seconds / 3600))}h ${pad(Math.floor(seconds / 60) % 60)}m ${pad(seconds % 60)}s`}</span>;
}

export function CricketApp({mode, initialChallenge, initialSquad}: {
  mode: Mode; initialChallenge: Challenge; initialSquad?: string;
}) {
  const router = useRouter();
  const [challenge, setChallenge] = useState(initialChallenge);
  const [draft, setDraft] = useState(() => newDraft(mode, initialChallenge.day));
  const [squadId, setSquadId] = useState(() => initialSquad && squadsById.has(initialSquad) ? initialSquad : "mi-2020");
  const [role, setRole] = useState<Role | "all">("all");
  const [pending, setPending] = useState<string>();
  const [dailyResult, setDailyResult] = useState<RunResult | null>(null);
  const [ready, setReady] = useState(mode !== "daily");
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const lineupPanel = useRef<HTMLElement>(null);
  const rollHeading = useRef<HTMLHeadingElement>(null);
  const fieldMode = mode !== "practice";
  const {lineup} = draft;

  useEffect(() => {
    setDraft(readDraft(mode, initialChallenge.day));
    if (mode !== "daily") return;
    const controller = new AbortController();
    fetch("/api/game", {signal: controller.signal}).then(async (response) => {
      if (!response.ok) throw new Error("Daily challenge unavailable");
      const data = await response.json();
      if (controller.signal.aborted) return;
      setChallenge(data.challenge);
      setDailyResult(data.result);
      if (data.challenge.day !== initialChallenge.day) setDraft(readDraft(mode, data.challenge.day));
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage("The daily challenge couldn’t load. Refresh to reconnect.");
    });
    return () => controller.abort();
  }, [mode, initialChallenge.day]);

  useEffect(() => {
    if (mode !== "daily") return;
    const timer = setTimeout(() => window.location.reload(), Math.max(0, challenge.closesAt - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [mode, challenge.closesAt]);

  const deck = mode === "practice" ? [] : rollDeck(mode, challenge.day, lineup.draft?.seed || "");
  const squad = mode === "practice" ? squadsById.get(squadId)! : draft.revealed ? deck[draft.draw] : undefined;
  const picked = lineup.ids.map((id) => playersById.get(id)!);
  const credits = budget - picked.reduce((total, player) => total + player.cost, 0);
  const overseas = picked.filter((player) => player.overseas).length;
  const issue = validateLineup(lineup, mode, challenge.day);
  const locked = mode === "daily" && Boolean(dailyResult);
  const full = picked.length === 11;
  const rerolls = rerollLimit - (draft.draw - picked.length);
  const selected = pending ? playersById.get(pending) : undefined;

  function save(next: DraftState) {
    setDraft(next);
    setMessage("");
    try {
      localStorage.setItem(draftStorageKey(mode, challenge.day), JSON.stringify(next));
    } catch {
      // Keep the current draft in memory.
    }
  }

  function updateLineup(next: Lineup) {
    save({...draft, lineup: next});
  }

  function openDraw(reroll = false) {
    if (!fieldMode || locked || full || (reroll && rerolls <= 0)) return;
    setPending(undefined);
    setRole("all");
    const seed = lineup.draft?.seed || (mode === "daily" ? challenge.day : crypto.randomUUID());
    const next = {...draft, draw: draft.draw + Number(reroll), revealed: true};
    save({...next, lineup: {...lineup, draft: {seed, picks: lineup.draft?.picks ?? []}}});
  }

  function removePlayer(id: string, rewind?: number) {
    const ids = lineup.ids.filter((playerId) => playerId !== id);
    const keeper = lineup.keeper === id ? ids.find((playerId) => playersById.get(playerId)?.role === "WK") ?? "" : lineup.keeper;
    const next = {...lineup, ids, keeper, captain: lineup.captain === id ? "" : lineup.captain};
    if (rewind !== undefined && lineup.draft) {
      save({
        draw: rewind, revealed: true,
        lineup: {...next, draft: {...lineup.draft, picks: lineup.draft.picks.slice(0, -1)}},
      });
      setPending(undefined);
      setRole("all");
    } else {
      updateLineup(next);
    }
  }

  function choose(player: Player) {
    if (locked || pickIssue(picked, player)) return;
    const next = {...lineup, ids: [...lineup.ids, player.id], keeper: lineup.keeper || (player.role === "WK" ? player.id : "")};
    if (mode === "practice") {
      updateLineup(next);
      return;
    }
    if (!draft.revealed || !lineup.draft || player.squad !== squad?.id) return;
    save({
      draw: draft.draw + 1, revealed: false,
      lineup: {...next, draft: {...lineup.draft, picks: [...lineup.draft.picks, {draw: draft.draw, id: player.id}]}},
    });
    setPending(undefined);
    setRole("all");
    requestAnimationFrame(() => {
      if (next.ids.length === 11) lineupPanel.current?.focus();
      else rollHeading.current?.focus({preventScroll: true});
    });
  }

  function move(index: number, direction: -1 | 1) {
    const other = index + direction;
    if (other < 0 || other >= lineup.ids.length) return;
    const ids = [...lineup.ids];
    [ids[index], ids[other]] = [ids[other], ids[index]];
    updateLineup({...lineup, ids});
  }

  function quickFill() {
    const players = completeDraft(picked, squads, (player) => playerRatings.get(player.id)?.overall);
    if (!players) {
      setMessage("Free up a roster spot or some credits, then try again.");
      return;
    }
    updateLineup({...lineup, ids: players.map((player) => player.id),
      keeper: lineup.keeper || players.find((player) => player.role === "WK")!.id});
  }

  function openResult(result: RunResult, replay: boolean) {
    rememberRun(result, mode);
    router.push(`/results?mode=${mode}${replay ? "&summary=1" : ""}`);
  }

  async function simulate() {
    if (issue || playing || !ready) return;
    confirmation.current?.close();
    setPlaying(true);
    setMessage("");
    try {
      const response = await fetch("/api/game", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({mode, day: challenge.day, lineup}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The simulation couldn’t finish.");
      if (mode === "daily") setDailyResult(data.result);
      openResult(data.result, false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The simulation couldn’t finish.");
    } finally {
      setPlaying(false);
    }
  }

  const lastPick = lineup.draft?.picks.at(-1);
  const roster = squad?.players.filter((player) => role === "all" || player.role === role) ?? [];
  const canPick = squad?.players.some((player) => !pickIssue(picked, player));

  return <main className="shell draft-page">
    <div className="draft-masthead">
      <div><p className="eyebrow">{mode === "daily" ? <CalendarDays size={15} /> : <Dices size={15} />} IPL DRAFT CHALLENGE</p>
        <h1>{headings[mode]}</h1>
        <p>{mode === "daily" ? "Same squads and rolls for everyone." : fieldMode ? "Roll a squad. Pick one player. Build your playing XI." : "Browse any squad and build your own all-era XI."}</p></div>
      {mode === "daily" ? <div className="deadline"><Clock3 size={17} /> Resets in <Countdown until={challenge.closesAt} /></div>
        : <Link className="outline" href={fieldMode ? "/free" : "/play"}>{fieldMode ? "Free draft" : "Solo draft"}</Link>}
    </div>

    {locked && dailyResult ? <section className="panel completed">
      <Trophy size={35} /><h2>Today’s XI is locked</h2>
      <p>Open your scorecards or switch to Solo Draft for another run.</p>
      <button className="primary" onClick={() => openResult(dailyResult, true)}>View your result</button>
    </section> : <div className="draft-layout arena-layout">
      <section className="panel draft-panel">
        <div className="section-heading">
          <div><h2 ref={rollHeading} tabIndex={-1}>{fieldMode ? full ? "Draft complete" : `Pick ${picked.length + 1} of 11` : "Draft pool"}</h2>
            <p>{fieldMode ? full ? "Arrange your batting order and name a captain." : "One player from each squad you roll." : "Choose a franchise and season."}</p></div>
          {fieldMode && !full && <span className="reroll-count">{rerolls} re-roll{rerolls === 1 ? "" : "s"} left</span>}
        </div>
        {fieldMode && full ? <div className="roll-stage full-stage">
          <Check size={32} /><h3>All 11 players drafted</h3><p>Win {qualifyingWins} of {leagueMatches} league matches to reach the semifinal.</p>
          <button className="primary" onClick={() => lineupPanel.current?.focus()}><ListOrdered size={17} /> Review playing XI</button>
        </div> : !squad ? <div className="roll-stage">
          <div className="roll-die"><Dices size={57} strokeWidth={1.4} /></div>
          <h3>{picked.length ? "Roll for your next pick" : "Which squad will you draw?"}</h3>
          <p>Find a player from a real IPL franchise and season.</p>
          <button className="primary" onClick={() => openDraw()}><Dices size={19} /> Roll squad</button>
        </div> : <>
          <div className="squad-banner" style={{"--club": clubColors[squad.short]} as CSSProperties}>
            <span className="team-mark"><Shield size={19} />{squad.short}</span>
            <div className="squad-title"><strong>{squad.club}</strong><span>{squad.year} IPL season</span></div>
            {fieldMode ? <button className="outline roll" disabled={rerolls <= 0} onClick={() => openDraw(true)}>
              <RotateCcw size={16} /> Re-roll</button> : <label className="squad-select">
              <span className="visually-hidden">Franchise and season</span>
              <select value={squad.id} onChange={(event) => {setSquadId(event.target.value); setRole("all");}}>
                {[...new Set(squads.map((option) => option.year))].sort((a, b) => b - a).map((year) => <optgroup key={year} label={String(year)}>
                  {squads.filter((option) => option.year === year).map((option) =>
                    <option key={option.id} value={option.id}>{option.club} {option.year}</option>)}
                </optgroup>)}
              </select><ChevronsUpDown size={16} />
            </label>}
          </div>
          <div className="roster-tools">
            <div className="filters" aria-label="Filter by player role">
              <button aria-pressed={role === "all"} onClick={() => setRole("all")}>All players</button>
              {roles.map((item) => <button key={item} aria-pressed={role === item} onClick={() => setRole(item)} title={roleNames[item]}>{item}</button>)}
            </div>
            <span className="roster-count">{roster.length} players</span>
          </div>
          {selected && <div className="pending-pick">
            <div><span>Selected player</span><strong>{selected.name}</strong></div>
            <button className="icon-action" aria-label="Cancel player selection" onClick={() => setPending(undefined)}><X size={17} /></button>
            <button className="primary" onClick={() => choose(selected)}><Check size={16} /> Add to XI</button>
          </div>}
          {fieldMode && !canPick && <p className="lineup-hint">This squad can’t fill your remaining places. Re-roll or undo your last pick.</p>}
          {roster.length ? <div className="player-grid">
            {roster.map((player) => {
              const added = lineup.ids.includes(player.id);
              return <PlayerCard key={player.id} player={player} added={added} selected={pending === player.id}
                unavailable={pickIssue(picked, player)} onSelect={() => {
                  if (fieldMode) setPending(player.id);
                  else if (added) removePlayer(player.id);
                  else choose(player);
                }} />;
            })}
          </div> : <p className="inline-empty">No players match that role in this squad.</p>}
        </>}
      </section>

      <aside className="panel lineup-panel" id="lineup" ref={lineupPanel} tabIndex={-1}>
        <div className="section-heading"><div><h2>Your playing XI</h2><p>Batting order and captain</p></div>
          <div className="lineup-counter"><strong>{picked.length}</strong><span> / 11</span></div></div>
        <Pitch players={picked} captain={lineup.captain} />
        <div className="lineup-credits">
          <span><Zap size={15} /> <strong>{credits}</strong> credits left</span>
          <span><Globe2 size={15} /> <strong>{overseas} / {maxOverseas}</strong> overseas</span>
        </div>
        <div className="role-counts">{roles.map((item) => <span key={item} title={roleNames[item]}><strong>
          {picked.filter((player) => player.role === item).length}</strong>{item}</span>)}</div>
        {!!picked.length && <ol className="batting-order">
          {picked.map((player, index) => <li key={player.id}>
            <span className="batting-position">{index + 1}</span>
            <div className="batting-player"><strong>{player.name}</strong>
              <span>{player.club} {player.year} · {player.role} {lineup.keeper === player.id && "· Keeping"}</span></div>
            <button className="icon-action captain-toggle" title="Appoint captain" aria-label={`Appoint ${player.name} captain`}
              aria-pressed={lineup.captain === player.id} onClick={() => updateLineup({...lineup, captain: player.id})}>C</button>
            {player.role === "WK" && <button className="icon-action keeper-toggle" title="Designate wicketkeeper"
              aria-label={`Designate ${player.name} wicketkeeper`} aria-pressed={lineup.keeper === player.id}
              onClick={() => updateLineup({...lineup, keeper: player.id})}>WK</button>}
            <div className="order-arrows">
              <button className="icon-action" disabled={!index} aria-label={`Move ${player.name} up`} onClick={() => move(index, -1)}><ArrowUp size={13} /></button>
              <button className="icon-action" disabled={index === picked.length - 1} aria-label={`Move ${player.name} down`} onClick={() => move(index, 1)}><ArrowDown size={13} /></button>
            </div>
            {!fieldMode && <button className="icon-action remove" aria-label={`Remove ${player.name}`} onClick={() => removePlayer(player.id)}><X size={15} /></button>}
          </li>)}
        </ol>}
        <div className="lineup-features">
          <span className={lineup.keeper ? "met" : ""}>{lineup.keeper ? <Check size={14} /> : <Shield size={14} />} Keeper</span>
          <span className={picked.filter(canBowl).length >= 5 ? "met" : ""}><Target size={14} /> {Math.min(picked.filter(canBowl).length, 5)}/5 bowling options</span>
          <span className={lineup.captain ? "met" : ""}><Flag size={14} /> Captain</span>
        </div>
        {full && <label className="name-field">Team name
          <input maxLength={32} value={lineup.name} onChange={(event) => updateLineup({...lineup, name: event.target.value})} />
        </label>}
        {message && <p className="error" role="alert">{message}</p>}
        {full && issue && <p className="lineup-hint">{issue}</p>}
        <button className="primary simulate" onClick={() => mode === "daily" ? confirmation.current?.showModal() : void simulate()}
          disabled={Boolean(issue) || playing || !ready}><Trophy size={17} /> {playing ? "Simulating…" : "Play tournament"}</button>
        <div className="lineup-actions">
          {!fieldMode && <button className="quiet" disabled={full} onClick={quickFill}><Sparkles size={15} /> Quick fill</button>}
          {lastPick && <button className="quiet" onClick={() => removePlayer(lastPick.id, lastPick.draw)}><Undo2 size={15} /> Undo last pick</button>}
          {(picked.length > 0 || draft.draw > 0) && <button className="quiet" onClick={() => {
            save(newDraft(mode, challenge.day));
            setPending(undefined);
            setRole("all");
          }}><RotateCcw size={15} /> Restart XI</button>}
        </div>
      </aside>
    </div>}
    {!locked && <button className="mobile-review primary" onClick={() => lineupPanel.current?.focus()}>
      <ListOrdered size={17} /> Review XI <strong>{picked.length}/11</strong></button>}

    <dialog className="dialog" ref={confirmation}>
      <div className="dialog-header"><h2>Lock your daily XI?</h2><form method="dialog"><button className="icon-action" aria-label="Cancel"><X size={20} /></button></form></div>
      <p>You’ll enter <strong>{lineup.name}</strong> in today’s challenge. You get one ranked run today.</p>
      <div className="confirm-actions"><form method="dialog"><button className="outline">Edit XI</button></form>
        <button className="primary" onClick={() => void simulate()}><Trophy size={17} /> Lock and play</button></div>
    </dialog>
  </main>;
}

function PlayerCard({player, added, selected, unavailable, onSelect}: {
  player: Player; added: boolean; selected: boolean; unavailable: string | null; onSelect: () => void;
}) {
  const rating = playerRatings.get(player.id)!;
  return <article className={`player-card role-${player.role.toLowerCase()} ${selected || added ? "picked" : ""}`}
    style={{"--club": clubColors[player.club]} as CSSProperties}>
    <div className="player-top"><span className="player-monogram" aria-hidden>{initials(player.name)}</span>
      <span className="card-rating" title={`Season rating · Performance ${rating.performance} · Impact ${rating.impact} · Importance ${rating.importance}`}
        aria-label={`Season rating ${rating.overall} out of ${playerScale}`}><strong>{rating.overall}</strong><small>/{playerScale}</small></span>
      <span className="player-price" title={`${player.cost} credits`}><Zap size={13} /> {player.cost}</span></div>
    <h3 title={player.name}>{player.name}</h3>
    <div className="player-meta"><span className="role-badge">{roleNames[player.role]}</span>
      {player.overseas && <Globe2 size={13} aria-label="Overseas player" />}</div>
    <div className="player-bottom">
      <div><strong>{player.matches}</strong><span>MAT</span></div>
      <div><strong>{player.runs}</strong><span>RUNS</span></div>
      <div><strong>{player.wickets}</strong><span>WKTS</span></div>
      <button className="pick-button" disabled={Boolean(unavailable) && !added} onClick={onSelect}
        title={added ? "Remove from XI" : unavailable || "Select player"}
        aria-label={`${added ? "Remove" : "Select"} ${player.name}`} aria-pressed={selected || added}>
        {added || selected ? <Check size={17} /> : <Plus size={17} />}
      </button>
    </div>
  </article>;
}
