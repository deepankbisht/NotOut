"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {
  ArrowDown, ArrowUp, Check, ChevronsUpDown, Clock3, Dices, Flag, Globe2,
  ListOrdered, RotateCcw, Shield, Target, Trophy, Undo2, X,
} from "lucide-react";
import {
  canBowl, clubColors, completeDraft, draftAvailability, maxOverseas, playersById, rerollLimit,
  roleNames, roles, rollDeck, squads, squadsById, validateLineup,
  type Lineup, type Mode, type Player, type Role,
} from "../lib/draft";
import type {RunResult} from "../lib/simulation";
import {playerRatings, seasonRatingDetails} from "../lib/ratings";
import {leagueMatches, minimumBowlingOptions, qualifyingWins} from "../lib/rules";
import {readDraft, rememberDraft, type DraftState} from "./draft-session";
import {rememberRun} from "./results/run-storage";
import {Pitch} from "./pitch";

type Challenge = {day: string; closesAt: number};
const blank: Lineup = {ids: [], captain: "", keeper: "", name: "My IPL XI"};
const headings: Record<Mode, string> = {solo: "Solo draft", daily: "Daily draft", practice: "Free draft"};

function newDraft(mode: Mode, day: string, seed = ""): DraftState {
  return {
    lineup: {...blank, draft: mode === "practice" ? undefined : {seed: mode === "daily" ? day : seed, picks: []}},
    draw: 0,
    revealed: mode === "practice",
  };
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
  const [dailyUnavailable, setDailyUnavailable] = useState(false);
  const [dailyRequest, setDailyRequest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const lineupPanel = useRef<HTMLElement>(null);
  const rollHeading = useRef<HTMLHeadingElement>(null);
  const fieldMode = mode !== "practice";
  const {lineup} = draft;

  useEffect(() => {
    const saved = readDraft(mode, initialChallenge.day);
    if (saved) setDraft(saved);
  }, [mode, initialChallenge.day]);

  useEffect(() => {
    if (mode !== "daily") return;
    setReady(false);
    const controller = new AbortController();
    fetch("/api/game", {signal: controller.signal}).then(async (response) => {
      if (!response.ok) throw new Error("Daily challenge unavailable");
      const data = await response.json();
      if (controller.signal.aborted) return;
      setChallenge(data.challenge);
      setDailyResult(data.result);
      if (data.challenge.day !== initialChallenge.day) {
        setDraft(readDraft(mode, data.challenge.day) ?? newDraft(mode, data.challenge.day));
        setPending(undefined);
        setRole("all");
      }
      setDailyUnavailable(false);
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setDailyUnavailable(true);
    });
    return () => controller.abort();
  }, [mode, initialChallenge.day, dailyRequest]);

  useEffect(() => {
    if (mode !== "daily") return;
    const timer = setTimeout(() => window.location.reload(), Math.max(0, challenge.closesAt - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [mode, challenge.closesAt]);

  const seed = lineup.draft?.seed ?? "";
  const deck = useMemo(() => mode === "practice" ? [] : rollDeck(mode, challenge.day, seed),
    [mode, challenge.day, seed]);
  const squad = mode === "practice" ? squadsById.get(squadId)! : draft.revealed ? deck[draft.draw] : undefined;
  const picked = useMemo(() => lineup.ids.map((id) => playersById.get(id)!), [lineup.ids]);
  const available = useMemo(() => squad && draftAvailability(picked, squad.players, fieldMode ? deck.slice(draft.draw + 1) : undefined),
    [picked, squad, fieldMode, deck, draft.draw]);
  const bowlingOptions = picked.filter(canBowl).length;
  const overseas = picked.filter((player) => player.overseas).length;
  const issue = validateLineup(lineup, mode, challenge.day);
  const locked = mode === "daily" && Boolean(dailyResult);
  const full = picked.length === 11;
  const rerolls = rerollLimit - (draft.draw - picked.length);
  const canReroll = rerolls > 0 && Boolean(available?.canReroll);
  const selected = pending ? playersById.get(pending) : undefined;

  function save(next: DraftState) {
    setDraft(next);
    setMessage("");
    rememberDraft(mode, challenge.day, next);
  }

  function updateLineup(next: Lineup) {
    save({...draft, lineup: next});
  }

  function openDraw(reroll = false) {
    if (!fieldMode || locked || full || (reroll && !canReroll)) return;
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
    if (locked || available?.issues.get(player.id) !== null) return;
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
      setMessage("Replace an earlier pick to leave room for a keeper and five bowling options.");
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
  const canPick = squad?.players.some((player) => available?.issues.get(player.id) === null);
  const visiblePick = roster.some((player) => available?.issues.get(player.id) === null);
  const finalRole = !lineup.keeper ? "a wicketkeeper" : bowlingOptions < minimumBowlingOptions ? "a bowling option" : "an eligible player";

  return <main className="shell draft-page">
    <div className="draft-masthead">
      <div>
        <h1>{headings[mode]}</h1>
        <p>{mode === "daily" ? "Same squads and rolls for everyone." : fieldMode ? "Roll a squad. Pick one player. Build your playing XI." : "Browse any squad and build your own all-era XI."}</p></div>
      {mode === "daily" ? <div className="deadline"><Clock3 size={17} /> Resets in <Countdown until={challenge.closesAt} /></div>
        : <Link className="outline" href={fieldMode ? "/free" : "/play"}>{fieldMode ? "Free draft" : "Solo draft"}</Link>}
    </div>

    {dailyUnavailable && <section className="panel daily-reconnect">
      <p className="error" role="alert">The Daily Draft couldn’t connect. Retry to continue with your picks.</p>
      <button className="outline" onClick={() => {
        setDailyUnavailable(false);
        setDailyRequest((request) => request + 1);
      }}>Retry connection</button>
    </section>}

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
          <div className="brand-ball roll-ball" aria-hidden />
          <h3>{picked.length ? "Roll for your next pick" : "Draw your first squad"}</h3>
          <p>Each roll reveals one IPL franchise and season.</p>
          <button className="primary" onClick={() => openDraw()}><Dices size={19} /> Roll squad</button>
        </div> : <>
          <div className="squad-banner" style={{"--club": clubColors[squad.short]} as CSSProperties}>
            <span className="team-mark">{squad.short}</span>
            <div className="squad-title"><strong>{squad.club}</strong><span>{squad.year} IPL season</span></div>
            {fieldMode ? <button className="outline roll" disabled={!canReroll}
              title={rerolls > 0 && !canReroll ? "Re-rolling would leave no valid XI." : undefined} onClick={() => openDraw(true)}>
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
            <button className="primary" disabled={available?.issues.get(selected.id) !== null}
              onClick={() => choose(selected)}><Check size={16} /> Add to XI</button>
          </div>}
          {picked.length === 10 && <p className="lineup-hint">Pick {finalRole} to complete your XI.</p>}
          {!full && !canPick && <p className="lineup-hint">
            {fieldMode ? canReroll ? "Re-roll for a squad that can complete your XI." : "Undo your last pick to leave room for a valid XI."
              : "Try another squad or replace an earlier pick to complete your XI."}
          </p>}
          {!full && canPick && !visiblePick && <p className="lineup-hint">Switch to All players to see eligible picks.</p>}
          {roster.length ? <div className="table-scroll roster-scroll">
            <table className="draft-table" aria-label={`${squad.club} ${squad.year} player roster`}>
              <thead><tr>
                <th scope="col">Player</th>
                <th scope="col" className="draft-matches"><abbr title="Matches played">Mat</abbr></th>
                <th scope="col">Runs</th><th scope="col"><abbr title="Wickets">Wkts</abbr></th>
                <th scope="col">Rating</th>
                <th scope="col"><span className="visually-hidden">Draft action</span></th>
              </tr></thead>
              {roles.map((group) => {
                const members = roster.filter((player) => player.role === group)
                  .sort((a, b) => playerRatings.get(b.id)!.overall - playerRatings.get(a.id)!.overall);
                if (!members.length) return null;
                return <tbody key={group}>
                  <tr className="draft-role-heading"><th colSpan={6} scope="rowgroup">{`${roleNames[group]}s`}</th></tr>
                  {members.map((player) => {
                    const added = lineup.ids.includes(player.id);
                    return <PlayerRow key={player.id} player={player} added={added} removable={added && !fieldMode} selected={pending === player.id}
                      unavailable={available?.issues.get(player.id) ?? null} onSelect={() => {
                        if (added) {
                          if (!fieldMode) removePlayer(player.id);
                        } else if (fieldMode) setPending(player.id);
                        else choose(player);
                      }} />;
                  })}
                </tbody>;
              })}
            </table>
          </div> : <p className="inline-empty">No players match that role in this squad.</p>}
        </>}
      </section>

      <aside className="panel lineup-panel" id="lineup" ref={lineupPanel} tabIndex={-1}>
        <div className="section-heading"><div><h2>Your playing XI</h2><p>Batting order and captain</p></div>
          <div className="lineup-counter"><strong>{picked.length}</strong><span> / 11</span></div></div>
        <Pitch players={picked} captain={lineup.captain} />
        <div className="lineup-overseas"><Globe2 size={15} /> <strong>{overseas} / {maxOverseas}</strong> overseas</div>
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
          <span className={bowlingOptions >= minimumBowlingOptions ? "met" : ""}><Target size={14} />
            {bowlingOptions >= minimumBowlingOptions ? bowlingOptions : `${bowlingOptions}/${minimumBowlingOptions}`} bowling options</span>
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
          {!fieldMode && <button className="quiet" disabled={full} onClick={quickFill}><ListOrdered size={15} /> Quick fill</button>}
          {lastPick && <button className="quiet" onClick={() => removePlayer(lastPick.id, lastPick.draw)}><Undo2 size={15} /> Undo last pick</button>}
          {(picked.length > 0 || fieldMode && draft.revealed) && <button className="quiet" onClick={() => {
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

function PlayerRow({player, added, removable, selected, unavailable, onSelect}: {
  player: Player; added: boolean; removable: boolean; selected: boolean; unavailable: string | null; onSelect: () => void;
}) {
  const rating = playerRatings.get(player.id)!;
  const blocked = removable ? null : unavailable;
  const reasonId = blocked ? `pick-issue-${player.id}` : undefined;
  const action = removable ? `Remove ${player.name}` : added ? `${player.name} already drafted` : `Select ${player.name}`;
  return <tr className={selected || added ? "picked" : undefined}>
    <th scope="row" className="player-identity"><strong>{player.name}</strong>
      <span>{roleNames[player.role]}{player.role !== "BOWL" && canBowl(player) && " · Can bowl"}
        {player.overseas && <Globe2 size={12} aria-label="Overseas player" />}</span>
    </th>
    <td className="draft-matches">{player.matches}</td>
    <td>{player.runs}</td>
    <td>{player.wickets}</td>
    <td className="draft-rating"><span title={seasonRatingDetails(rating)}
      aria-label={`Season rating ${rating.overall}`}><strong>{rating.overall}</strong></span></td>
    <td className="draft-action">
      <button className="pick-button" disabled={Boolean(blocked)} onClick={onSelect}
        title={removable ? "Remove from XI" : blocked ?? "Select player"}
        aria-label={action} aria-describedby={reasonId} aria-pressed={selected || added}>
        {removable ? "Remove" : added ? "Drafted" : selected ? <Check size={16} /> : "Pick"}
      </button>
      {reasonId && <span className="visually-hidden" id={reasonId}>{blocked}</span>}
    </td>
  </tr>;
}
