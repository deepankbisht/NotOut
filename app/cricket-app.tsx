"use client";

import Link from "next/link";
import {anonymous, ownSide} from "../lib/team-name";
import {useRouter} from "next/navigation";
import {useEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {
  ArrowUp, Check, Clock3, Dices, Flag, Globe2,
  ListOrdered, RotateCcw, Shield, Target, Trophy, X,
} from "lucide-react";
import {
  battingBands, battingPositions, battingSlotIssue, canBowl, canCompleteDraft, clubColors, defaultBowlingOrder,
  fillRolledDraft, lowerOrderStart, maxOverseas, nextPlayableRoll, playersById, playsAt, rerollLimit, roleNames, roles, rollDeck, squadsById, validateLineup,
  type Challenge, type Formation, type Lineup, type Mode, type Player, type Role,
} from "../lib/draft";
import type {RunResult} from "../lib/simulation";
import {playerRatings, seasonRatingDetails} from "../lib/ratings";
import {leagueMatches, minimumBowlingOptions, qualifyingWins} from "../lib/rules";
import {readDraft, rememberDraft, type DraftState} from "./draft-session";
import {clearRun, readRun, rememberRun, type SavedRun} from "./results/run-storage";
import {PlayerOrder} from "./player-order";
import {Countdown} from "./countdown";
import {gameRequest, RetryLater, recoverDaily} from "./game-request";
import {useRetryDelay} from "./use-retry-delay";
import {DraftSummary, Strength} from "./draft-tools";
import {Rankings, MyRanks} from "./rankings/board";
import {bowlingPlans, scheduledOvers, type BowlingPlan} from "../lib/bowling-plan";
import {challengeLink, lineupCode} from "../lib/lineup-link";
import {ChallengeButton, RivalPreview, requestFriendDraft} from "./challenge";
import {SquadChangeButtons} from "./squad-changes";
import type {SquadChange} from "../lib/multiplayer";
import {FormationPicker} from "./formation-picker";
import {Pitch} from "./pitch";

const blank: Lineup = {ids: battingPositions.map(() => ""), captain: "", keeper: "", name: ownSide};
const headings: Record<Mode, string> = {solo: "Solo draft", daily: "Daily draft", practice: "Free draft"};

function newDraft(mode: Mode, day: string, friendMode = false): DraftState {
  return {
    lineup: {...blank, draft: friendMode ? undefined : {seed: mode === "daily" ? day : "", picks: []}},
    draw: 0,
    rerollsLeft: rerollLimit,
    revealed: false,
  };
}

export function CricketApp({mode, initialChallenge, sharedXI, rival, inviting}: {
  mode: Mode; initialChallenge: Challenge; sharedXI?: Lineup | null; rival?: Lineup | null; inviting?: boolean;
}) {
  const router = useRouter();
  const [day, setDay] = useState(initialChallenge.day);
  const [deadline, setDeadline] = useState<number>();
  const friendMode = !!rival || !!inviting;
  const challenge = rival ? lineupCode(rival) : undefined;
  const draftKey = friendMode ? "friend/" + (challenge ?? "invite") : mode;
  const freeMode = mode === "practice" && !friendMode;
  const [draft, setDraft] = useState(() => newDraft(mode, initialChallenge.day, friendMode));
  const [drawAttempt, setDrawAttempt] = useState(0);
  const [drawError, setDrawError] = useState("");
  const [role, setRole] = useState<Role | "all">("all");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [battingSlot, setBattingSlot] = useState(0);
  const slotFilter = useRef<HTMLSelectElement>(null);
  const [offer, setOffer] = useState(sharedXI);
  const [orderTab, setOrderTab] = useState<"batting" | "bowling">("batting");
  const [pending, setPending] = useState<string>();
  const [dailyResult, setDailyResult] = useState<RunResult | null>(null);
  const [lastRun, setLastRun] = useState<SavedRun>();
  const [ready, setReady] = useState(mode !== "daily");
  const [dailyUnavailable, setDailyUnavailable] = useState(false);
  const [dailyRequest, setDailyRequest] = useState(0);
  const {retry: dailyRetry, waitForRetry: delayDaily} = useRetryDelay();
  const {waiting, retry: playRetry, waitForRetry} = useRetryDelay();
  const [playing, setPlaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const submission = useRef<AbortController | null>(null);
  const activeDay = useRef(initialChallenge.day);
  const lineupPanel = useRef<HTMLElement>(null);
  const rollHeading = useRef<HTMLHeadingElement>(null);
  const [changing, setChanging] = useState(false);
  const friendRequest = useRef<AbortController | null>(null);
  const {lineup} = draft;
  const blind = Boolean(draft.blind);
  const plan = lineup.bowlingPlan ?? "balanced";

  useEffect(() => {
    setLastRun(readRun(mode));
    const saved = readDraft(draftKey, initialChallenge.day);
    if (saved) setDraft(saved);
  }, [draftKey, mode, initialChallenge.day]);

  const seed = lineup.draft?.seed ?? "";
  const needsDraw = !friendMode && mode !== "daily" && !seed;
  useEffect(() => {
    if (!needsDraw || readDraft(draftKey, day)?.lineup.draft?.seed) return;
    const controller = new AbortController();
    gameRequest<{seed: string}>(controller.signal, "?draw=" + mode).then(({response, data}) => {
      if (!response.ok || !data.seed) throw new Error();
      if (controller.signal.aborted) return;
      setDraft(current => ({...current, lineup: {...current.lineup, draft: {seed: data.seed, picks: []}}}));
    }).catch(() => {
      if (!controller.signal.aborted) setDrawError("Couldn’t get a new draw. Check your connection and try again.");
    });
    return () => controller.abort();
  }, [needsDraw, mode, drawAttempt, draftKey, day]);

  useEffect(() => () => friendRequest.current?.abort(), []);

  useEffect(() => () => submission.current?.abort(), [mode, day]);

  useEffect(() => {
    if (mode !== "daily" || dailyRetry) return;
    setReady(false);
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    // Reconcile a suspended tab with the server without resending a daily entry.
    let loading = true;
    function recheck() {
      if (loading || document.hidden || submission.current) return;
      loading = true;
      setDailyRequest((request) => request + 1);
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) recheck();
    }
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", restored);
    window.addEventListener("online", recheck);
    gameRequest<{challenge: Challenge; result: RunResult | null}>(controller.signal).then(({response, data}) => {
      if (!response.ok) throw new Error("Daily challenge unavailable");
      if (controller.signal.aborted) return;
      const {day, closesAt, serverTime} = data.challenge;
      setDeadline(performance.now() + closesAt - serverTime);
      setDailyResult(data.result);
      if (data.result || day !== activeDay.current) confirmation.current?.close();
      if (day !== activeDay.current) {
        activeDay.current = day;
        setDay(day);
        setDraft(readDraft(mode, day) ?? newDraft(mode, day));
        setPending(undefined);
        setRole("all");
        setBattingSlot(0);
        setEligibleOnly(false);
        setOrderTab("batting");
        setMessage("");
      }
      setDailyUnavailable(false);
      setReady(true);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      // Keep the retry control reachable if the tab woke with the lock dialog open.
      confirmation.current?.close();
      setDailyUnavailable(true);
      if (error instanceof RetryLater) delayDaily(error);
      else retry = setTimeout(() => setDailyRequest((request) => request + 1), 30_000);
    }).finally(() => {
      loading = false;
    });
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("online", recheck);
      controller.abort();
      clearTimeout(retry);
    };
  }, [mode, initialChallenge.day, dailyRequest, dailyRetry, delayDaily]);

  useEffect(() => {
    if (mode !== "daily" || deadline === undefined) return;
    const timer = setTimeout(() => setDailyRequest((request) => request + 1), Math.max(0, deadline - performance.now()) + 1000);
    return () => clearTimeout(timer);
  }, [mode, deadline]);

  const deck = useMemo(() => seed ? rollDeck(mode, day, seed) : [], [mode, day, seed]);
  const slots = useMemo(() => lineup.ids.map((id) => playersById.get(id)), [lineup.ids]);
  const picked = slots.filter((player) => player !== undefined);
  const current = useMemo(() => {
    if (friendMode) {
      const room = draft.friend;
      const squad = room?.squad && squadsById.get(room.squad);
      if (!squad || !room.options) return;
      const options = room.options;
      const issues = new Map(squad.players.map(player => [player.id, options[player.id]
        ? null : player.matches ? "No valid place in your current XI." : "No match appearance was recorded for this season."] as const));
      return {draw:draft.draw, squad, available:{issues,placements:new Map(Object.entries(options)),canReroll:false}};
    }
    if (draft.revealed) return nextPlayableRoll(slots, deck, draft.draw, lineup.formation);
  }, [friendMode, draft.friend, draft.revealed, draft.draw, deck, slots, lineup.formation]);
  const {squad, available, draw = draft.draw} = current ?? {};
  const bowlers = lineup.bowlingOrder?.map((id) => playersById.get(id)!) ?? defaultBowlingOrder(picked.filter(canBowl));
  const bowlingOptions = bowlers.length;
  const overseas = picked.filter((player) => player.overseas).length;
  const issue = validateLineup(lineup, mode, day);
  const locked = mode === "daily" && Boolean(dailyResult);
  const full = picked.length === 11;
  const rerolls = draft.rerollsLeft;
  const rerollCount = <span className="reroll-count">{rerolls} re-roll{rerolls === 1 ? "" : "s"} left</span>;
  const canReroll = rerolls > 0 && Boolean(available?.canReroll);
  const selected = pending ? playersById.get(pending) : undefined;
  const placements = selected ? (available?.placements.get(selected.id) ?? [])
    .filter((position) => !battingSlot || position === battingSlot) : [];

  function filterBySlot(position: number) {
    setBattingSlot(position);
    setRole("all");
    setPending(undefined);
    requestAnimationFrame(() => {
      slotFilter.current?.focus({preventScroll: true});
      slotFilter.current?.scrollIntoView({block: "nearest", behavior: "instant"});
    });
  }

  function save(next: DraftState) {
    if (next.lineup.ids !== lineup.ids || next.draw !== draft.draw) setBattingSlot(0);
    const order = next.lineup.bowlingOrder;
    if (order && next.lineup.ids !== lineup.ids) {
      const eligible = next.lineup.ids.filter((id) => id && canBowl(playersById.get(id)!));
      const retained = order.filter((id) => eligible.includes(id));
      next = {...next, lineup: {...next.lineup, bowlingOrder: [...retained, ...eligible.filter((id) => !retained.includes(id))]}};
    }
    if (!next.lineup.ids.some(Boolean)) setOrderTab("batting");
    setDraft(next);
    setMessage("");
    rememberDraft(draftKey, day, next);
  }

  function updateLineup(next: Lineup) {
    save({...draft, draw, lineup: next});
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
    panel.scrollTop = 0;
    panel.focus({preventScroll: true});
    panel.scrollIntoView({block: "start", behavior: "instant"});
  }

  function applyFormation(formation?: Formation) {
    const remaining = friendMode ? undefined : deck.slice(draw);
    if (formation && !canCompleteDraft(slots, remaining, formation)) {
      return "The remaining rolls can’t fill this formation. Try another mix or use a flexible XI.";
    }
    setPending(undefined);
    setRole("all");
    setBattingSlot(0);
    updateLineup({...lineup, formation});
    return undefined;
  }

  async function friendAction(action: "roll" | "reroll" | "pick", data: {change?: SquadChange; id?: string; position?: number} = {}) {
    if (!friendMode || friendRequest.current || full) return;
    const controller = new AbortController();
    friendRequest.current = controller;
    setChanging(true);
    setMessage("");
    try {
      const room = await requestFriendDraft(draft.friend, lineup.formation, action, data, controller.signal);
      if (controller.signal.aborted) return;
      const seat = room.seats[0];
      const {ids,keeper} = seat.lineup;
      setRole("all");
      setBattingSlot(0);
      setPending(undefined);
      save({...draft, friend:room, revealed:!!room.squad, rerollsLeft:seat.rerolls,
        lineup:{...lineup, ids, keeper:lineup.keeper || keeper}});
      if (room.phase === "confirm") requestAnimationFrame(reviewLineup);
      else if (!room.squad) focusDraft();
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Try your roll again.");
    } finally {
      friendRequest.current = null;
      if (!controller.signal.aborted) setChanging(false);
    }
  }

  function openDraw(reroll = false) {
    if (friendMode) return void friendAction("roll");
    if (!seed || locked || full || (reroll ? !canReroll : draft.revealed)) return;
    setPending(undefined);
    setRole("all");
    save({...draft, draw: draw + Number(reroll), rerollsLeft: rerolls - Number(reroll), revealed: true});
  }

  function choose(player: Player, position: number) {
    if (locked || !available?.placements.get(player.id)?.includes(position)) return;
    if (friendMode) return void friendAction("pick", {id:player.id, position});
    const ids = [...lineup.ids];
    ids[position - 1] = player.id;
    const next = {...lineup, ids, keeper: lineup.keeper || (player.role === "WK" ? player.id : "")};
    setPending(undefined);
    if (!draft.revealed || !lineup.draft || player.squad !== squad?.id) return;
    save({
      ...draft, draw: draw + 1, revealed: false,
      lineup: {...next, draft: {...lineup.draft, picks: [...lineup.draft.picks, {draw, id: player.id}]}},
    });
    setRole("all");
    if (ids.every(Boolean)) requestAnimationFrame(reviewLineup);
    else focusDraft();
  }

  function canMoveBatter(from: number, to: number) {
    const player = slots[from];
    const other = slots[to];
    if (friendMode && !full) return false;
    return Boolean(player && playsAt(player, to + 1) && (!other || playsAt(other, from + 1)));
  }

  function moveBatter(from: number, to: number) {
    const player = slots[from];
    const other = slots[to];
    if (!player) return;
    if (friendMode && !full) return "Finish drafting your XI before changing the order.";
    const mismatch = !playsAt(player, to + 1) ? {player, position: to + 1}
      : other && !playsAt(other, from + 1) ? {player: other, position: from + 1} : null;
    if (mismatch) return battingSlotIssue(mismatch.player, mismatch.position);
    const next = [...slots];
    [next[from], next[to]] = [next[to], next[from]];
    if (!other && !canCompleteDraft(next, deck.slice(draw), lineup.formation)) {
      return "That move would leave an open batting slot you can’t fill.";
    }
    if (!other) {
      setPending(undefined);
      setRole("all");
    }
    updateLineup({...lineup, ids: next.map((player) => player?.id ?? "")});
  }

  function swapBowlers(from: number, to: number) {
    const bowlingOrder = bowlers.map((player) => player.id);
    [bowlingOrder[from], bowlingOrder[to]] = [bowlingOrder[to], bowlingOrder[from]];
    updateLineup({...lineup, bowlingOrder});
  }

  function quickFill() {
    if (!freeMode || !lineup.draft || !seed || full) return;
    const filled = fillRolledDraft(slots, deck, draw, lineup.formation);
    if (!filled) {
      setMessage("These rolls can’t finish your XI. Adjust your formation or restart the draft.");
      return;
    }
    const {players, picks, next} = filled;
    setPending(undefined);
    save({...draft, draw: next, revealed: false, lineup: {...lineup,
      draft: {...lineup.draft, picks: [...lineup.draft.picks, ...picks]},
      ids: players.map(player => player.id),
      keeper: lineup.keeper || players.find(player => player.role === "WK")!.id}});
    requestAnimationFrame(reviewLineup);
  }

  function openResult(result: RunResult, replay: boolean) {
    rememberRun(result, mode);
    router.push(`/results?mode=${mode}${replay ? "&summary=1" : ""}`);
  }

  async function simulate() {
    if (waiting || issue || submission.current || !ready || locked) return;
    const controller = new AbortController();
    submission.current = controller;
    confirmation.current?.close();
    setPlaying(true);
    setMessage("");
    try {
      type Reply = {result?: RunResult; error?: string; sessionRequired?: boolean};
      async function submit() {
        const reply = await gameRequest<Reply>(controller.signal, "", {mode, day, lineup: {...lineup, name: undefined}, challenge, draftCode:draft.friend?.code});
        // A gateway may time out after a successful write. A busy queue explicitly
        // returns Retry-After before accepting work and needs no recovery lookup.
        if (mode === "daily" && reply.response.status >= 500 && !reply.response.headers.has("Retry-After")) {
          throw new Error("Couldn’t confirm your Daily result. Your picks are safe. Try again.");
        }
        return reply;
      }
      const submitted = await submit().catch(async (error) => {
        if (error instanceof RetryLater || mode !== "daily" || controller.signal.aborted) throw error;
        setChecking(true);
        const result = await recoverDaily(controller.signal, day);
        if (!result) throw error;
        return {restored: result};
      });
      if (controller.signal.aborted) return;
      if ("restored" in submitted) {
        setDailyResult(submitted.restored);
        openResult(submitted.restored, false);
        return;
      }
      const {response, data} = submitted;
      if (mode === "daily" && response.status === 409 && !data.sessionRequired) {
        setDailyRequest((request) => request + 1);
        return;
      }
      if (!response.ok || !data.result) throw new Error(data.error || "The simulation couldn’t finish. Your picks are safe.");
      if (mode === "daily") setDailyResult(data.result);
      openResult(data.result, false);
    } catch (error) {
      if (!controller.signal.aborted && error instanceof RetryLater) waitForRetry(error);
      else if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "The simulation couldn’t finish.");
    } finally {
      submission.current = null;
      setChecking(false);
      setPlaying(false);
    }
  }

  const isEligible = (player: Player) => available?.issues.get(player.id) === null;
  const roster = squad?.players.filter((player) => (role === "all" || player.role === role)
    && (!battingSlot || available?.placements.get(player.id)?.includes(battingSlot))
    && (!eligibleOnly || isEligible(player))) ?? [];
  const canPick = squad?.players.some((player) => available?.issues.get(player.id) === null);
  const eligibleCount = roster.filter(isEligible).length;
  const finalRole = !lineup.keeper ? "a wicketkeeper" : bowlingOptions < minimumBowlingOptions ? "a bowling option" : "a player";
  const lastRival = lastRun?.result.rival;
  const sameOpponent = lastRival ? Boolean(rival && lineupCode(lastRival) === challenge) : !rival;
  const completed = lastRun?.playback?.revealed;
  const finished = lastRun && completed === lastRun.result.matches.length;
  const canReturn = lastRun && completed !== undefined && sameOpponent && !playing && !offer && !inviting &&
    (mode !== "daily" || (locked && !finished && lastRun.result.lineup.draft?.seed === day));

  return <main className="shell draft-page">
    <div className="draft-masthead">
      <div>
        <p className="eyebrow">THE DRAFT ROOM / {friendMode ? "FRIENDS" : mode === "daily" ? "DAILY" : mode === "practice" ? "FREE" : "SOLO"}</p>
        <h1>{rival ? "Head-to-head" : inviting ? "Challenge a friend" : headings[mode]}</h1>
        <p>{rival ? "Roll a random IPL squad for each pick to face the challenger in one match." : inviting ?
          "Roll a random squad for each pick, appoint a captain and share your challenge link." : mode === "daily" ? "Same squad order for everyone. Squads that can’t fit your XI are skipped." : freeMode ? "Roll a random squad for each pick. Quick fill rolls the rest." : "Roll a squad. Pick one player. Build your playing XI."}</p></div>
      {mode === "daily" ? <div className="deadline"><Clock3 size={17} /> Resets in <Countdown until={deadline} /></div>
        : !freeMode && <Link className="outline" href="/free">Free draft</Link>}
    </div>

    {canReturn && <div className="resume-run panel">
      <span><Trophy size={16} /> {!finished && lastRun.result.name === anonymous ? ownSide : lastRun.result.name} · {finished ? lastRun.result.stage
        : rival ? "Head-to-head" : `${completed} ${completed === 1 ? "match" : "matches"} completed`}</span>
      <Link className="quiet" href={`/results?mode=${mode}`}>{finished ? "View last scorecard" : rival ? "Resume match" : "Resume tournament"}</Link>
    </div>}
    {rival && <RivalPreview rival={rival} leave={() => router.replace("/free")} />}
    {rival === null && <section className="panel shared-xi">
      <p role="alert">This challenge link is invalid. Ask for a fresh link or play a Free Draft.</p>
      <Link className="outline" href="/free" replace>Free Draft</Link>
    </section>}
    {mode === "practice" && offer !== undefined && <section className="panel shared-xi">
      {offer ? <>
        <div><h2>Shared playing XI</h2>
          <p>{playersById.get(offer.captain)?.name} (C) · {playersById.get(offer.keeper)?.name} (WK)</p>
          <details><summary>Preview batting order</summary>
            <ol>{offer.ids.map((id) => {
              const p = playersById.get(id)!;
              return <li key={id}>{p.name} · {p.club} {p.year}</li>;
            })}</ol>
          </details>
        </div>
        <Link className="primary" href={challengeLink(offer)} prefetch={false}>Face this XI</Link>
      </> : <p role="alert">This XI link is invalid or the players are no longer eligible. You can still draft your own team.</p>}
      <button className="outline" onClick={() => {
        setOffer(undefined);
        window.history.replaceState(null, "", "/free");
      }}>Dismiss</button>
    </section>}
    {dailyUnavailable && <section className="panel daily-reconnect">
      <p className="error" role="alert">{dailyRetry
        ? `${dailyRetry.message} Daily Draft will reconnect at ${new Date(dailyRetry.until).toLocaleTimeString()}.`
        : "The Daily Draft couldn’t connect. Retry to continue with your picks."}</p>
      <button className="outline" disabled={Boolean(dailyRetry)} onClick={() => {
        setDailyUnavailable(false);
        setDailyRequest((request) => request + 1);
      }}>Retry connection</button>
    </section>}

    {playing && <div className="submission-status" role="status">
      <Clock3 size={17} />
      {checking ? "Checking for your saved result. Your XI won’t be submitted again." :
        rival ? "Playing your head-to-head match…" : "Simulating your tournament. Keep this page open."}
    </div>}
    {locked && dailyResult ? <section className="panel completed">
      <Trophy size={35} /><h2>Today’s XI is locked</h2>
      <MyRanks day={day} />
      <p>Open your scorecards or switch to Solo Draft for another run.</p>
      <button className="primary" onClick={() => openResult(dailyResult, true)}>View your result</button>
    </section> : <div className="draft-layout arena-layout" aria-busy={playing || changing} inert={playing || changing}>
      <div className="draft-column">
      <section className="panel draft-panel">
        <div className="section-heading">
          <div><h2 ref={rollHeading} tabIndex={-1}>{full ? "Draft complete" : `Pick ${picked.length + 1} of 11`}</h2>
            <p>{full ? "Set your batting and bowling orders and name a captain." : freeMode ? rerollCount : "One player from each squad you roll."}</p></div>
          {mode !== "practice" && !full && rerollCount}
          {freeMode && !full && <button className="outline" disabled={needsDraw} onClick={quickFill}><ListOrdered size={15} /> Quick fill</button>}
        </div>
        {needsDraw && drawError && <div className="daily-reconnect">
          <p role="alert" className="error">{drawError}</p>
          <button type="button" className="outline" onClick={() => {
            setDrawError("");
            setDrawAttempt(attempt => attempt + 1);
          }}>Retry draw</button>
        </div>}
        {!full && !draft.friend && !needsDraw && <FormationPicker key={day} players={picked} formation={lineup.formation} onApply={applyFormation} />}
        {friendMode && message && <p className="error" role="alert">{message}</p>}
        {mode === "solo" && !draft.revealed && !picked.length && <div className="difficulty-pick">
          <div className="segments" role="group" aria-label="Draft difficulty">
            <button aria-pressed={!blind} onClick={() => save({...draft, blind: false})}>Classic</button>
            <button aria-pressed={blind} onClick={() => save({...draft, blind: true})}>Blind draft</button>
          </div>
          <p>{blind ? "Draft from memory. Season stats and ratings unlock after you play." :
            "Compare ratings and season stats as you draft."}</p>
        </div>}
        {full ? <div className="complete-draft">
          <DraftSummary players={picked} lineup={lineup} blind={blind} />
          <p>{rival ? "One T20. A tie goes to a Super Over." : inviting ? "Copy the link below your XI once you’ve named a captain." :
            <>Win {qualifyingWins} of {leagueMatches} league matches to reach the semifinal.</>}</p>
          <button className="primary" onClick={reviewLineup}><ListOrdered size={17} /> Review playing XI</button>
        </div> : !squad && draft.revealed ? <p className="lineup-hint" role="alert">
          No remaining squad can complete this XI. Adjust your formation or restart the draft.
        </p> : !squad ? <div className="roll-stage">
          <div className="roll-prompt" aria-hidden="true"><Dices size={32} /></div>
          <h3>{picked.length ? "Roll for your next pick" : "Draw your first squad"}</h3>
          <p>{friendMode ? `Each roll gives you a random team and year. ${rerolls} of ${rerollLimit} changes left for your XI.` :
            "Each roll reveals one IPL franchise and season."}</p>
          <button className="primary" disabled={needsDraw} onClick={() => openDraw()}><Dices size={19} /> Roll squad</button>
        </div> : <>
          <div className="squad-banner" style={{"--club": clubColors[squad.short]} as CSSProperties}>
            <span className="team-mark">{squad.short}</span>
            <div className="squad-title"><strong>{squad.club}</strong><span>{squad.year} IPL season</span></div>
            {!friendMode && <button className="outline roll" disabled={!canReroll}
              title={rerolls > 0 && !canReroll ? "Re-rolling would leave no valid XI." : undefined} onClick={() => openDraw(true)}>
              <RotateCcw size={16} /> Re-roll</button>}
          </div>
          {friendMode && <SquadChangeButtons squad={squad} left={rerolls} available={draft.friend?.changes}
            onChange={change => void friendAction("reroll",{change})}/>}
          <div className="eligibility-bar">
            {!full && <select aria-label="Filter by batting slot" ref={slotFilter} value={battingSlot}
              onChange={(event) => filterBySlot(Number(event.target.value))}>
              <option value={0}>All slots</option>
              {battingPositions.map((position) => !slots[position - 1] &&
                <option key={position} value={position}>Bat at {position}</option>)}
            </select>}
            <label><input type="checkbox" checked={eligibleOnly} onChange={(event) => setEligibleOnly(event.target.checked)} />
              Eligible only</label>
            <span role="status">{eligibleCount} available</span>
          </div>
          <div className="roster-header">
            <div className="roster-tools">
              <div className="filters" aria-label="Filter by player role">
                <button aria-pressed={role === "all"} onClick={() => setRole("all")} aria-label="All players">All<span> players</span></button>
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
          {battingSlot >= lowerOrderStart && <p className="lineup-hint">Nos. 8–11 accept any bowler or all-rounder who played that season.</p>}
          {picked.length === 10 && <p className="lineup-hint">Pick {finalRole} who can bat at No. {slots.findIndex((player) => !player) + 1}.</p>}
          {!friendMode && rerolls > 0 && !canReroll && <p className="lineup-hint">
            No other squad can complete your XI from here.
          </p>}
          {!full && canPick && !eligibleCount && !battingSlot && <p className="lineup-hint">Switch to All players to see eligible picks.</p>}
          {roster.length ? <div className="table-scroll roster-scroll">
            <table className="draft-table" aria-label={`${squad.club} ${squad.year} player roster`}>
              <thead><tr>
                <th scope="col">Player</th>
                {!blind && <><th scope="col" className="draft-matches"><abbr title="Matches played">Mat</abbr></th>
                <th scope="col">Runs</th><th scope="col"><abbr title="Wickets">Wkts</abbr></th>
                <th scope="col">Rating</th></>}
                <th scope="col"><span className="visually-hidden">Draft action</span></th>
              </tr></thead>
              {roles.map((group) => {
                const members = roster.filter((player) => player.role === group)
                  .sort((a, b) => blind ? a.name.localeCompare(b.name, "en")
                    : (playerRatings.get(b.id)?.overall ?? -1) - (playerRatings.get(a.id)?.overall ?? -1));
                if (!members.length) return null;
                return <tbody key={group}>
                  <tr className="draft-role-heading"><th colSpan={blind ? 2 : 6} scope="rowgroup">{`${roleNames[group]}s`}</th></tr>
                  {members.map((player) => {
                    const added = lineup.ids.includes(player.id);
                    return <PlayerRow key={player.id} player={player} blind={blind} added={added} selected={pending === player.id}
                      unavailable={available?.issues.get(player.id) ?? null} onSelect={() => {
                        if (added) return;
                        setPending(player.id);
                        setOrderTab("batting");
                      }} />;
                  })}
                </tbody>;
              })}
            </table>
          </div> : <p className="inline-empty">{battingSlot ? <>
            No eligible players match this filter at No. {battingSlot}. <button className="quiet" onClick={() => {
              setEligibleOnly(false);
              filterBySlot(0);
            }}>Clear filters</button>
          </> : eligibleOnly ? "No eligible players match this filter." : "No players match that role in this squad."}</p>}
        </>}
      </section>
      {mode !== "practice" && !full && <div className="draft-rankings" hidden={draft.revealed}><Rankings compact /></div>}
      </div>

      <aside className="panel lineup-panel" id="lineup" ref={lineupPanel} tabIndex={-1}>
        <div className="section-heading"><div><h2>Your playing XI</h2>
          <p>{selected ? `Choose a batting slot for ${selected.name}` : full && !lineup.captain ? "Tap C beside a player to name your captain." : squad && !full ? "Tap an open number to find eligible players." : "Batting order, bowling order and captain"}</p></div>
          <div className="lineup-counter"><strong>{picked.length}</strong><span> / 11</span></div></div>
        {squad && !full && <button className="mobile-back quiet" onClick={focusDraft}><ArrowUp size={15} /> Back to squad</button>}
        <Pitch players={slots} captain={lineup.captain}
          filter={squad ? {position: battingSlot, onChange: filterBySlot} : undefined}
          placement={selected ? {name: selected.name, positions: placements, onPlace: (position) => choose(selected, position)} : undefined} />
        <div className="lineup-overseas"><Globe2 size={15} /> <strong>{overseas} / {maxOverseas}</strong> overseas</div>
        <Strength players={picked} lineup={lineup} blind={blind} />
        <>
          <div className="segments order-tabs" role="group" aria-label="Lineup order">
            <button type="button" aria-pressed={orderTab === "batting"} onClick={() => setOrderTab("batting")}>Batting order</button>
            <button type="button" aria-pressed={orderTab === "bowling"} onClick={() => setOrderTab("bowling")}>Bowling order</button>
          </div>
          {orderTab === "batting" ? <PlayerOrder key="batting" label="Batting order" players={slots} bands={battingBands}
            details={(player) => `${player.club} ${player.year} · ${slotLabel(player)}`}
            canMove={canMoveBatter} onSwap={moveBatter}
            placement={selected ? {positions: placements, onPlace: (position) => choose(selected, position)} : undefined}
            actions={(player) => <>
              <button className="icon-action captain-toggle" title="Appoint captain" aria-label={`Appoint ${player.name} captain`}
                aria-pressed={lineup.captain === player.id} onClick={() => {
                  updateLineup({...lineup, captain: player.id});
                  if (full && window.matchMedia("(max-width: 760px)").matches) {
                    requestAnimationFrame(() => lineupPanel.current?.querySelector(".simulate")?.scrollIntoView({block: "nearest", behavior: "instant"}));
                  }
                }}>C</button>
              {player.role === "WK" && <button className="icon-action keeper-toggle" title="Designate wicketkeeper"
                aria-label={`WK · Designate ${player.name} wicketkeeper`} aria-pressed={lineup.keeper === player.id}
                onClick={() => updateLineup({...lineup, keeper: player.id})}>WK</button>}
            </>} /> : <>
            <div className="segments bowling-plans" role="group" aria-label="Bowling plan">
              {(Object.keys(bowlingPlans) as BowlingPlan[]).map((key) =>
                <button key={key} type="button" aria-pressed={plan === key} onClick={() => updateLineup({...lineup, bowlingPlan: key})}>
                  {bowlingPlans[key].label}
                </button>)}
            </div>
            <p className="order-hint" aria-live="polite">{bowlingPlans[plan].detail}</p>
            {bowlers.length > 0 && <PlayerOrder key="bowling" label="Bowling order" players={bowlers}
              details={(_, index) => index < minimumBowlingOptions ? "Overs " + scheduledOvers(plan, index).join(", ") : "Reserve"}
              onSwap={swapBowlers} />}
          </>}
        </>
        <div className="lineup-features">
          <span className={lineup.keeper ? "met" : ""}>{lineup.keeper ? <Check size={14} /> : <Shield size={14} />} Keeper</span>
          <span className={bowlingOptions >= minimumBowlingOptions ? "met" : ""}><Target size={14} />
            {bowlingOptions >= minimumBowlingOptions ? bowlingOptions : `${bowlingOptions}/${minimumBowlingOptions}`} bowling options</span>
          <span className={lineup.captain ? "met" : ""}><Flag size={14} /> Captain</span>
        </div>
        <div className="lineup-submit" data-full={full}>
          {!friendMode && message && <p className="error" role="alert">{message}</p>}
          {playRetry && <p className="error" role="alert">{playRetry.message} Your XI is safe. Try again at {new Date(playRetry.until).toLocaleTimeString()}.</p>}
          {full && issue && <p className="lineup-hint">{issue}</p>}
          {freeMode && full && !issue && <Link className="outline" href="/free?invite=1">Start a friend draft</Link>}
          {inviting && !issue && <div className="draft-invite">
            <ChallengeButton key={lineupCode(lineup)} lineup={lineup} />
          </div>}
          {!inviting && <button className="primary simulate" onClick={() => mode === "daily" ? confirmation.current?.showModal() : void simulate()}
            disabled={Boolean(issue) || waiting || playing || !ready}><Trophy size={17} /> {checking ? "Checking result…" : playing ? "Simulating…" : rival ? "Play head-to-head" : "Play tournament"}</button>}
        </div>
        <div className="lineup-actions">
          {(picked.length > 0 || draft.revealed) && <button className="quiet" onClick={() => {
            if (!inviting) clearRun(mode);
            setLastRun(undefined);
            save(newDraft(mode, day, friendMode));
            setEligibleOnly(false);
            setPending(undefined);
            setRole("all");
            focusDraft();
          }}><RotateCcw size={15} /> Restart XI</button>}
        </div>
      </aside>
    </div>}
    <dialog className="dialog" ref={confirmation} aria-labelledby="lock-title">
      <div className="dialog-header"><h2 id="lock-title">Lock your daily XI?</h2><form method="dialog"><button className="icon-action" aria-label="Cancel"><X size={20} /></button></form></div>
      <p>You get one ranked run today. Your result appears anonymously. If you reach the top 100, you can name your team after the tournament. Your XI becomes public at midnight IST.</p>
      <div className="confirm-actions"><form method="dialog"><button className="outline">Edit XI</button></form>
        <button className="primary" disabled={!ready || playing || locked || waiting} onClick={() => void simulate()}><Trophy size={17} /> Lock and play</button></div>
    </dialog>
  </main>;
}

function slotLabel(player: Player) {
  if (!player.matches) return "No recorded appearance";
  const slots = battingPositions.filter(position => position < lowerOrderStart && playsAt(player, position)).map(String);
  if (playsAt(player, lowerOrderStart)) slots.push("8–11");
  return slots.length ? "Eligible at " + slots.join(", ") : "No eligible batting slot";
}

function PlayerRow({player, added, selected, unavailable, onSelect, blind}: {
  blind: boolean;
  player: Player; added: boolean; selected: boolean; unavailable: string | null; onSelect: () => void;
}) {
  const rating = playerRatings.get(player.id);
  const blocked = unavailable;
  const reasonId = blocked ? `pick-issue-${player.id}` : undefined;
  const action = added ? `${player.name} already drafted` : `Select ${player.name}`;
  return <tr className={selected || added ? "picked" : undefined}>
    <th scope="row" className="player-identity"><strong>{player.name}</strong>
      <span>{roleNames[player.role]}{canBowl(player) && " · Can bowl"}
        {player.overseas && <Globe2 size={12} aria-label="Overseas player" />}</span>
      <span className="season-slots" title={player.battingPositions.length ? "Batted at " + player.battingPositions.join(", ") : "Did not bat"}>
        {slotLabel(player)}</span>
      {blocked && !added && player.matches > 0 && <span className="pick-blocked">{blocked}</span>}
    </th>
    {!blind && <><td className="draft-matches">{player.matches}</td>
    <td>{player.runs}</td>
    <td>{player.wickets}</td>
    <td className="draft-rating">{rating ? <span title={seasonRatingDetails(rating)}
      aria-label={`Season rating ${rating.overall}`}><strong>{rating.overall}</strong></span>
      : <span aria-label="Unrated">–</span>}</td></>}
    <td className="draft-action">
      <button className="pick-button" disabled={Boolean(blocked)} onClick={onSelect}
        title={blocked ?? "Select player"}
        aria-label={action} aria-describedby={reasonId} aria-pressed={selected || added}>
        {added ? "Drafted" : selected ? <Check size={16} /> : "Select"}
      </button>
      {reasonId && <span className="visually-hidden" id={reasonId}>{blocked}</span>}
    </td>
  </tr>;
}
