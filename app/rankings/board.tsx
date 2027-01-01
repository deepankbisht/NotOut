"use client";

import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {Fragment, useEffect, useState} from "react";
import {ArrowRight, ChevronDown, Clock3, RefreshCw, Search, Trophy} from "lucide-react";
import type {Challenge} from "../../lib/draft";
import {brandName} from "../../lib/brand";
import type {Board, Position, Ranking, RankingView} from "../../lib/leaderboard";
import {challengeLink} from "../../lib/lineup-link";
import {Countdown} from "../countdown";
import {gameRequest, RetryLater} from "../game-request";
import {useRetryDelay} from "../use-retry-delay";

const dateLabel = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium", timeZone: "Asia/Kolkata"});
const formatDay = (day: string) => dateLabel.format(new Date(`${day}T12:00:00+05:30`));
const periods = {daily: "Daily", all: "All-time", previous: "Previous format"} as const;
type Feed = {rankings: (Ranking & {key: string})[]; total: number; deadline: number; day: string};
export type RankPair = {daily: Position | null; all: Position | null; namePending?: boolean; teamName?: string};
const boardLink = (view: RankingView) => view === "daily" ? "/rankings" : `/rankings?view=${view}`;

// Keep the last successful board on screen if a background refresh fails.
function useRankings<Input extends {challenge: Challenge}, Output>(query: string, select: (data: Input) => Output) {
  const [feed, setFeed] = useState<Output>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const {retry: backoff, waitForRetry} = useRetryDelay();
  useEffect(() => {
    if (backoff) return;
    const controller = new AbortController();
    let timer: number;
    let loading = false;
    async function refresh() {
      window.clearTimeout(timer);
      if (document.hidden || loading) return;
      loading = true;
      let delay = 30_000;
      try {
        const {response, data} = await gameRequest<Input>(controller.signal, `?rankings=${query}`);
        if (!response.ok) throw new Error("Leaderboard unavailable");
        if (controller.signal.aborted) return;
        setFeed(select(data));
        setError(false);
        delay = Math.max(1000, Math.min(delay, data.challenge.closesAt - data.challenge.serverTime + 500));
      } catch (error) {
        if (controller.signal.aborted) return;
        setError(true);
        if (error instanceof RetryLater) {
          waitForRetry(error);
          return;
        }
      } finally {
        loading = false;
      }
      timer = window.setTimeout(refresh, delay);
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) void refresh();
    }
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restored);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("online", refresh);
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, retry, select, backoff, waitForRetry]);

  return {feed, recovery: error && <div className="board-error" role="alert">
    <span>{feed ? "Showing the last available rankings." : "Rankings couldn’t load."}</span>
    {backoff && <span>Retrying at {new Date(backoff.until).toLocaleTimeString()}.</span>}
    <button className="quiet" disabled={Boolean(backoff)} onClick={() => setRetry((n) => n + 1)}><RefreshCw size={14} /> Retry</button>
  </div>};
}

function selectBoard({rankings, total, challenge}: Board & {challenge: Challenge}): Feed {
  // Names can repeat. Identify each public XI before filtering, independently of its current rank.
  const seen = new Map<string, number>();
  const rows = rankings.map(row => {
    const identity = JSON.stringify([row.day, row.name, row.mine, row.lineup]);
    const occurrence = seen.get(identity) ?? 0;
    seen.set(identity, occurrence + 1);
    return {...row, key: identity + occurrence};
  });
  return {rankings: rows, total, day: challenge.day, deadline: performance.now() + challenge.closesAt - challenge.serverTime};
}

function selectPosition({daily, all, challenge, namePending, teamName}: RankPair & {challenge: Challenge}) {
  return {daily, all, namePending, teamName, day: challenge.day};
}

export function MyRanks({day, onPosition}: {day?: string; onPosition?: (position?: RankPair) => void}) {
  const {feed, recovery} = useRankings("mine", selectPosition);
  useEffect(() => {
    onPosition?.(feed?.day === day ? feed : undefined);
  }, [day, feed, onPosition]);
  return <div className="my-ranks">
    {recovery}
    {feed && feed.day === day && (["daily", "all"] as const).map((tab) => {
      const place = feed[tab];
      return place && <Link key={tab} href={boardLink(tab)}>
        {periods[tab]} rank <strong>#{place.rank}</strong> of {place.total} <ArrowRight size={14} />
      </Link>;
    })}
    {feed && feed.day !== day && <Link href="/rankings?view=all">This draw has closed. See all-time rankings.</Link>}
  </div>;
}

export function Rankings({compact = false}: {compact?: boolean}) {
  const [preview, setPreview] = useState<RankingView>("daily");
  const view = useSearchParams().get("view");
  const tab = compact ? preview : view === "all" || view === "previous" ? view : "daily";
  return <section className={compact ? "panel board-preview" : "rankings-page"} aria-label="IPL rankings">
    {!compact && <div className="board-hero">
      <div><p className="eyebrow">{brandName} · Top 100</p><h1>Rankings</h1>
        <p>Win the league matches, reach the final and climb the table.</p></div>
      <Link className="primary" href="/daily">Open Daily Draft <ArrowRight size={16} /></Link>
    </div>}
    <div className={compact ? "compact-table" : "panel rankings-panel"}>
      <div className={compact ? "mode-bar section-heading" : "mode-bar"}>
        {compact && <h2><Trophy size={21} /> Leaderboard</h2>}
        <div className="segments" role="group" aria-label="Leaderboard period">
          {(Object.keys(periods) as RankingView[]).map((view) => compact && view === "previous" ? null :
            <button key={view} aria-pressed={tab === view} onClick={() => {
              if (compact) setPreview(view);
              else window.history.replaceState(null, "", boardLink(view));
            }}>{periods[view]}</button>)}
        </div>
        {!compact && <details className="board-rules"><summary>Ranking rules</summary>
          <p>{tab === "previous" ? "Five-match seasons are sorted by tournament finish, then average points." :
            "Total wins including knockouts come first, then team rating, then league net run rate (NRR) to three decimal places. Identical results share a rank. Each Daily Draft counts immediately on both boards. XIs become public after midnight IST."}</p>
        </details>}
      </div>
      <BoardRows key={tab} tab={tab} compact={compact} />
      {!compact && <Link className="quiet" href="/about#support">Report a name or request removal</Link>}
    </div>
  </section>;
}

function BoardRows({tab, compact}: {tab: RankingView; compact: boolean}) {
  const {feed, recovery} = useRankings(tab + (compact ? "&preview=1" : ""), selectBoard);
  return <>{recovery}
    {feed ? <Standings key={feed.day} feed={feed} tab={tab} compact={compact} /> :
      !recovery && <p className="inline-empty" role="status">Loading rankings…</p>}
    {compact && <div className="board-more">
      {feed && (tab === "daily"
        ? <div className="deadline"><Clock3 size={14} /> Resets in <Countdown until={feed.deadline} /></div>
        : <span>{feed.total.toLocaleString("en-IN")} {feed.total === 1 ? "entry" : "entries"}</span>)}
      <Link className="quiet" href={boardLink(tab)}>View full rankings <ArrowRight size={15} /></Link>
    </div>}
  </>;
}

function Standings({feed, tab, compact}: {feed: Feed; tab: RankingView; compact: boolean}) {
  const [query, setQuery] = useState("");
  const [personal, setPersonal] = useState(false);
  const [open, setOpen] = useState<string>();
  const {total, rankings, deadline, day} = feed;
  const previous = tab === "previous";
  const EmptyTitle = compact ? "h3" : "h2";
  const mine = rankings.find((row) => row.mine);
  const rows = rankings.filter((row) => (!personal || !mine || row.mine) &&
    row.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    {!compact && <div className="board-facts">
      <div><b>{total.toLocaleString("en-IN")}</b> {total === 1 ? "team" : "teams"} · {tab === "daily" ? formatDay(day) : periods[tab]}</div>
      {tab === "daily" && <div className="deadline"><Clock3 size={15} /> Resets in <Countdown until={deadline} /></div>}
      {mine && <div className="personal-place">{tab === "all" ? "Your best rank" : "Your rank"} <b>#{mine.rank}</b></div>}
    </div>}
    {!total ? <div className="ranking-empty">
      <span className="empty-place" aria-hidden="true">01</span>
      <EmptyTitle>{previous ? "No previous-format teams" : tab === "all" ? "No ranked teams yet" : "The first spot is open"}</EmptyTitle>
      <p>{previous ? "Only tournaments from the five-match league appear here." :
        "Finish a Daily Draft to put your XI on the board."}</p>
      {compact && <Link className="quiet" href="/daily">Play Daily Draft <ArrowRight size={15} /></Link>}
    </div> : <>
      {!compact && <div className="board-tools">
        <div className="board-filters">
          <label className="search-field"><Search size={16} /><input type="search" placeholder="Find a team" aria-label="Find a team"
            value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          {mine && <button className="outline" aria-pressed={personal} onClick={() => {
            setPersonal(!personal);
            setQuery("");
          }}>My teams only</button>}
        </div>
        <small>{tab === "daily" ? "Lineups unlock at midnight IST" :
          tab === "all" ? "Open a past team to inspect its XI" : "Original five-match format"}</small>
      </div>}
      {!rows.length ? <p className="inline-empty" role="status">No matching team in this table.</p> :
        <div className="table-scroll"><table className="standings-board" aria-label={`${periods[tab]} rankings`}>
          <thead><tr><th scope="col">Rank</th><th scope="col">Team</th><th scope="col">Wins</th>
            {!compact && !previous && <><th scope="col" className="wide-stat">League wins</th>
              <th scope="col" className="wide-stat"><abbr title="Net run rate">NRR</abbr></th></>}
            <th scope="col">{previous ? "Points" : "Rating"}</th>
            {!compact && <th scope="col" className="wide-stat">Finish</th>}</tr></thead>
          <tbody>{rows.map((row) => {
            const details = !compact && row.lineup?.length;
            const key = row.key;
            const expanded = open === key;
            return <Fragment key={key}>
              <tr className={row.mine ? "your-team-row" : undefined}>
                <td><span className="place" data-rank={row.rank}>#{row.rank}</span></td>
                <th scope="row">{details ? <button className="open-team" aria-expanded={expanded}
                  aria-label={`View lineup for ${row.name}`} onClick={() => setOpen(expanded ? undefined : key)}>
                  {row.name} <ChevronDown size={14} /></button> : row.name}
                  {row.mine && <small className="captain-tag">Your XI</small>}
                  {!compact && tab !== "daily" && <small className="rank-day">{formatDay(row.day)}</small>}
                  {!compact && <small className="narrow-stat">{row.stage}{!previous && ` · ${row.leagueWins} league wins · ${formatRate(row.nrr)} NRR`}</small>}
                </th>
                <td><strong>{row.wins}</strong></td>
                {!compact && !previous && <><td className="wide-stat">{row.leagueWins}</td>
                  <td className="wide-stat">{formatRate(row.nrr)}</td></>}
                <td className="rating-cell">{(previous ? row.legacyPoints : row.teamRating)?.toFixed(1)}</td>
                {!compact && <td className="wide-stat">{row.stage === "Champion" && <Trophy size={14} />} {row.stage}</td>}
              </tr>
              {expanded && row.lineup && <tr><td colSpan={previous ? 5 : 7}>
                <ol className="archived-xi" aria-label={`${row.name} playing XI`}>{row.lineup.map((player, i) =>
                  <li key={i}><strong>{player.name}{player.captain && " (C)"}{player.keeper && " (WK)"}</strong>
                    {player.year && <small>{player.club} {player.year} · {player.role} · {player.rating ?? "—"}</small>}</li>)}</ol>
                {!previous && <TryTeam players={row.lineup} />}
              </td></tr>}
            </Fragment>;
          })}</tbody>
        </table></div>}
    </>}
  </>;
}

function TryTeam({players}: {players: NonNullable<Ranking["lineup"]>}) {
  const captain = players.find((p) => p.captain)?.id;
  const keeper = players.find((p) => p.keeper)?.id;
  if (!captain || !keeper || players.length !== 11 || !players.every((p) => p.id)) return null;
  const bowlingOrder = players.filter((p) => p.bowlingSlot).sort((a, b) => a.bowlingSlot - b.bowlingSlot).map((p) => p.id);
  const bowlingPlan = players.find((p) => p.captain)?.bowlingPlan;
  const xi = {ids: players.map((p) => p.id), captain, keeper, bowlingOrder, bowlingPlan};
  return <div className="rival-links">
    <Link className="quiet" href={challengeLink(xi)} prefetch={false}>Face this XI <ArrowRight size={15} /></Link>
  </div>;
}

function formatRate(rate?: number) {
  return rate === undefined ? "—" : `${rate > 0 ? "+" : ""}${rate.toFixed(3)}`;
}
