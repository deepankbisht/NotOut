"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {
  ArrowUp, Check, ChevronsUpDown, Clock3, Dices, Flag, Globe2,
  ListOrdered, RotateCcw, Shield, Target, Trophy, Undo2, X,
} from "lucide-react";
import {
  battingBands, battingPositions, canBowl, canCompleteDraft, clubColors, completeDraft, defaultBowlingOrder,
  draftAvailability, maxOverseas, playersById, playsAt, rerollLimit, roleNames, roles, rollDeck, squads, squadsById, validateLineup,
  type Challenge, type Lineup, type Mode, type Player, type Role,
} from "../lib/draft";
import type {RunResult} from "../lib/simulation";
import {playerRatings, seasonRatingDetails} from "../lib/ratings";
import {leagueMatches, minimumBowlingOptions, qualifyingWins} from "../lib/rules";
import {readDraft, rememberDraft, type DraftState} from "./draft-session";
import {rememberRun} from "./results/run-storage";
import {PlayerOrder} from "./player-order";
import {Pitch} from "./pitch";

const blank: Lineup = {ids: battingPositions.map(() => ""), captain: "", keeper: "", name: "My IPL XI"};
const headings: Record<Mode, string> = {solo: "Solo draft", daily: "Daily draft", practice: "Free draft"};

function newDraft(mode: Mode, day: string, squadId?: string): DraftState {
  return {
    lineup: {...blank, draft: mode === "practice" ? undefined : {seed: mode === "daily" ? day : "", picks: []}},
    squadId,
    draw: 0,
    revealed: mode === "practice",
  };
}

function Countdown({until}: {until: number | undefined}) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    if (until === undefined) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - performance.now()) / 1000)));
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
  const [day, setDay] = useState(initialChallenge.day);
  const [deadline, setDeadline] = useState<number>();
  const linkedSquad = initialSquad && squadsById.has(initialSquad) ? initialSquad : undefined;
  const [draft, setDraft] = useState(() => newDraft(mode, initialChallenge.day, linkedSquad));
  const [role, setRole] = useState<Role | "all">("all");
  const [orderTab, setOrderTab] = useState<"batting" | "bowling">("batting");
  const [pending, setPending] = useState<string>();
  const [dailyResult, setDailyResult] = useState<RunResult | null>(null);
  const [ready, setReady] = useState(mode !== "daily");
  const [dailyUnavailable, setDailyUnavailable] = useState(false);
  const [dailyRequest, setDailyRequest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const submission = useRef<AbortController | null>(null);
  const activeDay = useRef(initialChallenge.day);
  const lineupPanel = useRef<HTMLElement>(null);
  const rollHeading = useRef<HTMLHeadingElement>(null);
  const fieldMode = mode !== "practice";
  const {lineup} = draft;

  useEffect(() => {
    const saved = readDraft(mode, initialChallenge.day);
    if (linkedSquad) {
      const next = {...(saved ?? newDraft(mode, initialChallenge.day)), squadId: linkedSquad};
      rememberDraft(mode, initialChallenge.day, next);
      setDraft(next);
    } else if (saved) setDraft(saved);
  }, [mode, initialChallenge.day, linkedSquad]);

  useEffect(() => () => submission.current?.abort(), [mode, day]);

  useEffect(() => {
    if (mode !== "daily") return;
    setReady(false);
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    fetch("/api/game", {signal: controller.signal}).then(async (response) => {
      if (!response.ok) throw new Error("Daily challenge unavailable");
      const data: {challenge: Challenge; result: RunResult | null} = await response.json();
      if (controller.signal.aborted) return;
      const {day, closesAt, serverTime} = data.challenge;
      setDeadline(performance.now() + closesAt - serverTime);
      setDailyResult(data.result);
      if (day !== activeDay.current) {
        activeDay.current = day;
        setDay(day);
        setDraft(readDraft(mode, day) ?? newDraft(mode, day));
        setPending(undefined);
        setRole("all");
        setOrderTab("batting");
        setMessage("");
        confirmation.current?.close();
      }
      setDailyUnavailable(false);
      setReady(true);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setDailyUnavailable(true);
      retry = setTimeout(() => setDailyRequest((request) => request + 1), 30_000);
    });
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [mode, initialChallenge.day, dailyRequest]);

  useEffect(() => {
    if (mode !== "daily" || deadline === undefined) return;
    const timer = setTimeout(() => setDailyRequest((request) => request + 1), Math.max(0, deadline - performance.now()) + 1000);
    return () => clearTimeout(timer);
  }, [mode, deadline]);

  const seed = lineup.draft?.seed ?? "";
  const deck = useMemo(() => mode === "practice" ? [] : rollDeck(mode, day, seed), [mode, day, seed]);
  const squad = mode === "practice" ? squadsById.get(draft.squadId ?? "mi-2020")! : draft.revealed ? deck[draft.draw] : undefined;
  const slots = useMemo(() => lineup.ids.map((id) => playersById.get(id)), [lineup.ids]);
  const picked = slots.filter((player) => player !== undefined);
  const available = useMemo(() => squad && draftAvailability(slots, squad.players, fieldMode ? deck.slice(draft.draw + 1) : undefined),
    [slots, squad, fieldMode, deck, draft.draw]);
  const bowlers = lineup.bowlingOrder?.map((id) => playersById.get(id)!) ?? defaultBowlingOrder(picked.filter(canBowl));
  const bowlingOptions = bowlers.length;
  const overseas = picked.filter((player) => player.overseas).length;
  const issue = validateLineup(lineup, mode, day);
  const locked = mode === "daily" && Boolean(dailyResult);
  const full = picked.length === 11;
  const rerolls = rerollLimit - (draft.draw - picked.length);
  const canReroll = rerolls > 0 && Boolean(available?.canReroll);
  const selected = pending ? playersById.get(pending) : undefined;
  const placements = selected ? available?.placements.get(selected.id) ?? [] : [];

  function save(next: DraftState) {
    const order = next.lineup.bowlingOrder;
    if (order && next.lineup.ids !== lineup.ids) {
      const eligible = next.lineup.ids.filter((id) => id && canBowl(playersById.get(id)!));
      const retained = order.filter((id) => eligible.includes(id));
      next = {...next, lineup: {...next.lineup, bowlingOrder: [...retained, ...eligible.filter((id) => !retained.includes(id))]}};
    }
    if (!next.lineup.ids.some(Boolean)) setOrderTab("batting");
    setDraft(next);
    setMessage("");
    rememberDraft(mode, day, next);
  }

  function updateLineup(next: Lineup) {
    save({...draft, lineup: next});
  }

  function focusDraft() {
    requestAnimationFrame(() => {
      const heading = rollHeading.current;
      if (!heading) return;
      heading.focus({preventScroll: true});
      heading.scrollIntoView({block: "nearest", behavior: "instant"});
    });
  }

  function reviewLineup() {
    const panel = lineupPanel.current;
    if (!panel) return;
    panel.focus({preventScroll: true});
    panel.scrollIntoView({block: "start", behavior: "instant"});
  }

  function openDraw(reroll = false) {
    if (!fieldMode || locked || full || (reroll && !canReroll)) return;
    setPending(undefined);
    setRole("all");
    const seed = lineup.draft?.seed || (mode === "daily" ? day : crypto.randomUUID());
    const next = {...draft, draw: draft.draw + Number(reroll), revealed: true};
    save({...next, lineup: {...lineup, draft: {seed, picks: lineup.draft?.picks ?? []}}});
  }

  function removePlayer(id: string, rewind?: number) {
    const ids = lineup.ids.map((playerId) => playerId === id ? "" : playerId);
    const keeper = lineup.keeper === id ? ids.find((playerId) => playersById.get(playerId)?.role === "WK") ?? "" : lineup.keeper;
    const next = {...lineup, ids, keeper, captain: lineup.captain === id ? "" : lineup.captain};
    if (rewind !== undefined && lineup.draft) {
      save({
        draw: rewind, revealed: true,
        lineup: {...next, draft: {...lineup.draft, picks: lineup.draft.picks.slice(0, -1)}},
      });
      setPending(undefined);
      setRole("all");
      focusDraft();
    } else {
      updateLineup(next);
    }
  }

  function choose(player: Player, position: number) {
    if (locked || !available?.placements.get(player.id)?.includes(position)) return;
    const ids = [...lineup.ids];
    ids[position - 1] = player.id;
    const next = {...lineup, ids, keeper: lineup.keeper || (player.role === "WK" ? player.id : "")};
    setPending(undefined);
    if (mode === "practice") {
      updateLineup(next);
      if (ids.every(Boolean)) requestAnimationFrame(reviewLineup);
      return;
    }
    if (!draft.revealed || !lineup.draft || player.squad !== squad?.id) return;
    save({
      draw: draft.draw + 1, revealed: false,
      lineup: {...next, draft: {...lineup.draft, picks: [...lineup.draft.picks, {draw: draft.draw, id: player.id}]}},
    });
    setRole("all");
    if (ids.every(Boolean)) requestAnimationFrame(reviewLineup);
    else focusDraft();
  }

  function canMoveBatter(from: number, to: number) {
    const player = slots[from];
    const other = slots[to];
    return Boolean(player && playsAt(player, to + 1) && (!other || playsAt(other, from + 1)));
  }

  function moveBatter(from: number, to: number) {
    const player = slots[from];
    const other = slots[to];
    if (!player) return;
    const mismatch = !playsAt(player, to + 1) ? {player, position: to + 1}
      : other && !playsAt(other, from + 1) ? {player: other, position: from + 1} : null;
    if (mismatch) return `${mismatch.player.name} did not bat at No. ${mismatch.position} in ${mismatch.player.year}.`;
    const next = [...slots];
    [next[from], next[to]] = [next[to], next[from]];
    if (!other && !canCompleteDraft(next, fieldMode ? deck.slice(draft.draw) : undefined)) {
      return "That move would leave an open batting slot you can’t fill.";
    }
    updateLineup({...lineup, ids: next.map((player) => player?.id ?? "")});
  }

  function swapBowlers(from: number, to: number) {
    const bowlingOrder = bowlers.map((player) => player.id);
    [bowlingOrder[from], bowlingOrder[to]] = [bowlingOrder[to], bowlingOrder[from]];
    updateLineup({...lineup, bowlingOrder});
  }

  function quickFill() {
    const players = completeDraft(slots, (player) => playerRatings.get(player.id)?.overall);
    if (!players) {
      setMessage("Replace an earlier pick to leave room for every batting position, a keeper and five bowling options.");
      return;
    }
    setPending(undefined);
    updateLineup({...lineup, ids: players.map((player) => player.id),
      keeper: lineup.keeper || players.find((player) => player.role === "WK")!.id});
  }

  function openResult(result: RunResult, replay: boolean) {
    rememberRun(result, mode);
    router.push(`/results?mode=${mode}${replay ? "&summary=1" : ""}`);
  }

  async function simulate() {
    if (issue || submission.current || !ready || locked) return;
    const controller = new AbortController();
    submission.current = controller;
    confirmation.current?.close();
    setPlaying(true);
    setMessage("");
    try {
      const response = await fetch("/api/game", {
        signal: controller.signal,
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({mode, day, lineup}),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (mode === "daily" && response.status === 409) {
        setDailyRequest((request) => request + 1);
        return;
      }
      if (!response.ok) throw new Error(data.error || "The simulation couldn’t finish.");
      if (mode === "daily") setDailyResult(data.result);
      openResult(data.result, false);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "The simulation couldn’t finish.");
    } finally {
      submission.current = null;
      setPlaying(false);
    }
  }

  const lastPick = lineup.draft?.picks.at(-1);
  const roster = squad?.players.filter((player) => role === "all" || player.role === role) ?? [];
  const canPick = squad?.players.some((player) => available?.issues.get(player.id) === null);
  const visiblePick = roster.some((player) => available?.issues.get(player.id) === null);
  const finalRole = !lineup.keeper ? "a wicketkeeper" : bowlingOptions < minimumBowlingOptions ? "a bowling option" : "a player";

  return <main className="shell draft-page">
    <div className="draft-masthead">
      <div>
        <h1>{headings[mode]}</h1>
        <p>{mode === "daily" ? "Same squads and rolls for everyone." : fieldMode ? "Roll a squad. Pick one player. Build your playing XI." : "Browse any squad and build your own all-era XI."}</p></div>
      {mode === "daily" ? <div className="deadline"><Clock3 size={17} /> Resets in <Countdown until={deadline} /></div>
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
    </section> : <div className="draft-layout arena-layout" aria-busy={playing} inert={playing}>
      <section className="panel draft-panel">
        <div className="section-heading">
          <div><h2 ref={rollHeading} tabIndex={-1}>{fieldMode ? full ? "Draft complete" : `Pick ${picked.length + 1} of 11` : "Draft pool"}</h2>
            <p>{fieldMode ? full ? "Set your batting and bowling orders and name a captain." : "One player from each squad you roll." : "Choose a franchise and season."}</p></div>
          {fieldMode && !full && <span className="reroll-count">{rerolls} re-roll{rerolls === 1 ? "" : "s"} left</span>}
        </div>
        {fieldMode && full ? <div className="roll-stage full-stage">
          <Check size={32} /><h3>All 11 players drafted</h3><p>Win {qualifyingWins} of {leagueMatches} league matches to reach the semifinal.</p>
          <button className="primary" onClick={reviewLineup}><ListOrdered size={17} /> Review playing XI</button>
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
              <select value={squad.id} onChange={(event) => {
                save({...draft, squadId: event.target.value});
                setRole("all");
                setPending(undefined);
              }}>
                {[...new Set(squads.map((option) => option.year))].sort((a, b) => b - a).map((year) => <optgroup key={year} label={String(year)}>
                  {squads.filter((option) => option.year === year).map((option) =>
                    <option key={option.id} value={option.id}>{option.club} {option.year}</option>)}
                </optgroup>)}
              </select><ChevronsUpDown size={16} />
            </label>}
          </div>
          <div className="roster-header">
            <div className="roster-tools">
              <div className="filters" aria-label="Filter by player role">
                <button aria-pressed={role === "all"} onClick={() => setRole("all")}>All players</button>
                {roles.map((item) => <button key={item} aria-pressed={role === item} onClick={() => {
                  setRole(item);
                  if (selected && selected.role !== item) setPending(undefined);
                }} title={roleNames[item]}>{item}</button>)}
              </div>
              <span className="roster-count">{roster.length} players</span>
              <button className="mobile-review primary" onClick={reviewLineup}>Review XI {picked.length}/11</button>
            </div>
            {selected && <div className="pending-pick">
              <div><span>Choose a batting slot</span><strong>{selected.name}</strong></div>
              <div className="pending-slots" role="group" aria-label={`Available batting slots for ${selected.name}`}>
                {placements.map((position) => <button key={position} type="button" className="outline"
                  aria-label={`Place ${selected.name} at No. ${position}`} onClick={() => choose(selected, position)}>{position}</button>)}
                {!placements.length && <span>{available?.issues.get(selected.id)}</span>}
              </div>
              <button className="icon-action" aria-label="Cancel player selection" onClick={() => setPending(undefined)}><X size={17} /></button>
            </div>}
          </div>
          {picked.length === 10 && <p className="lineup-hint">Pick {finalRole} who can bat at No. {slots.findIndex((player) => !player) + 1}.</p>}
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
                  .sort((a, b) => (playerRatings.get(b.id)?.overall ?? -1) - (playerRatings.get(a.id)?.overall ?? -1));
                if (!members.length) return null;
                return <tbody key={group}>
                  <tr className="draft-role-heading"><th colSpan={6} scope="rowgroup">{`${roleNames[group]}s`}</th></tr>
                  {members.map((player) => {
                    const added = lineup.ids.includes(player.id);
                    return <PlayerRow key={player.id} player={player} added={added} removable={added && !fieldMode} selected={pending === player.id}
                      unavailable={available?.issues.get(player.id) ?? null} onSelect={() => {
                        if (added) {
                          if (!fieldMode) removePlayer(player.id);
                        } else {
                          setPending(player.id);
                          setOrderTab("batting");
                        }
                      }} />;
                  })}
                </tbody>;
              })}
            </table>
          </div> : <p className="inline-empty">No players match that role in this squad.</p>}
        </>}
      </section>

      <aside className="panel lineup-panel" id="lineup" ref={lineupPanel} tabIndex={-1}>
        <div className="section-heading"><div><h2>Your playing XI</h2>
          <p>{selected ? `Choose a batting slot for ${selected.name}` : "Batting order, bowling order and captain"}</p></div>
          <div className="lineup-counter"><strong>{picked.length}</strong><span> / 11</span></div></div>
        {squad && <button className="mobile-back quiet" onClick={focusDraft}><ArrowUp size={15} /> Back to squad</button>}
        <Pitch players={slots} captain={lineup.captain}
          placement={selected ? {name: selected.name, positions: placements, onPlace: (position) => choose(selected, position)} : undefined} />
        <div className="lineup-overseas"><Globe2 size={15} /> <strong>{overseas} / {maxOverseas}</strong> overseas</div>
        <div className="role-counts">{roles.map((item) => <span key={item} title={roleNames[item]}><strong>
          {picked.filter((player) => player.role === item).length}</strong>{item}</span>)}</div>
        <>
          <div className="segments order-tabs" role="group" aria-label="Lineup order">
            <button type="button" aria-pressed={orderTab === "batting"} onClick={() => setOrderTab("batting")}>Batting order</button>
            <button type="button" aria-pressed={orderTab === "bowling"} onClick={() => setOrderTab("bowling")}>Bowling order</button>
          </div>
          {orderTab === "batting" ? <PlayerOrder key="batting" label="Batting order" players={slots} bands={battingBands}
            details={(player) => `${player.club} ${player.year} · Batted at ${player.battingPositions.join(", ")}`}
            canMove={canMoveBatter} onSwap={moveBatter}
            placement={selected ? {positions: placements, onPlace: (position) => choose(selected, position)} : undefined}
            actions={(player) => <>
              <button className="icon-action captain-toggle" title="Appoint captain" aria-label={`Appoint ${player.name} captain`}
                aria-pressed={lineup.captain === player.id} onClick={() => updateLineup({...lineup, captain: player.id})}>C</button>
              {player.role === "WK" && <button className="icon-action keeper-toggle" title="Designate wicketkeeper"
                aria-label={`Designate ${player.name} wicketkeeper`} aria-pressed={lineup.keeper === player.id}
                onClick={() => updateLineup({...lineup, keeper: player.id})}>WK</button>}
              {!fieldMode && <button className="icon-action remove" aria-label={`Remove ${player.name}`} onClick={() => removePlayer(player.id)}><X size={15} /></button>}
            </>} /> : <>
            <p className="order-hint">{bowlers.length
              ? "The first five bowl. The first two open and return late."
              : "Draft a bowling option to start setting your rotation."}</p>
            {bowlers.length > 0 && <PlayerOrder key="bowling" label="Bowling order" players={bowlers}
              details={(_, index) => index < 2 ? "New ball and late overs" : index < minimumBowlingOptions ? "Middle overs" : "Reserve"}
              onSwap={swapBowlers} />}
          </>}
        </>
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
            save(newDraft(mode, day, draft.squadId));
            setPending(undefined);
            setRole("all");
            focusDraft();
          }}><RotateCcw size={15} /> Restart XI</button>}
        </div>
      </aside>
    </div>}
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
  const rating = playerRatings.get(player.id);
  const blocked = removable ? null : unavailable;
  const reasonId = blocked ? `pick-issue-${player.id}` : undefined;
  const action = removable ? `Remove ${player.name}` : added ? `${player.name} already drafted` : `Select ${player.name}`;
  return <tr className={selected || added ? "picked" : undefined}>
    <th scope="row" className="player-identity"><strong>{player.name}</strong>
      <span>{roleNames[player.role]}{player.role !== "BOWL" && canBowl(player) && " · Can bowl"}
        {player.overseas && <Globe2 size={12} aria-label="Overseas player" />}</span>
      <span className="season-slots">{!player.matches ? "No recorded appearance" :
        player.battingPositions.length ? `Batted at ${player.battingPositions.join(", ")}` : "Did not bat"}</span>
    </th>
    <td className="draft-matches">{player.matches}</td>
    <td>{player.runs}</td>
    <td>{player.wickets}</td>
    <td className="draft-rating">{rating ? <span title={seasonRatingDetails(rating)}
      aria-label={`Season rating ${rating.overall}`}><strong>{rating.overall}</strong></span>
      : <span aria-label="Unrated">—</span>}</td>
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
