"use client";

import Link from "next/link";
import {useEffect, useState} from "react";
import {Archive, CalendarDays, Trophy, Users} from "lucide-react";
import type {Challenge} from "../../lib/draft";
import type {Ranking, RankingView} from "../../lib/leaderboard";
import {teamScale} from "../../lib/rules";

const dateLabel = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium", timeZone: "Asia/Kolkata"});
const refreshInterval = 30_000;

export function Rankings({day}: {day: string}) {
  const [tab, setTab] = useState<RankingView>("daily");
  const [feed, setFeed] = useState<{tab: RankingView; day?: string; rows: Ranking[]; error: boolean}>();
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    async function loadRankings() {
      try {
        const response = await fetch(`/api/game?rankings=${tab}`, {signal: controller.signal});
        if (!response.ok) throw new Error("Leaderboard unavailable");
        const {challenge, rankings}: {challenge: Challenge; rankings: Ranking[]} = await response.json();
        if (controller.signal.aborted) return;

        setFeed({tab, day: challenge.day, rows: rankings, error: false});
        const untilReset = Math.max(1000, challenge.closesAt - challenge.serverTime + 1000);
        timer = window.setTimeout(loadRankings, tab === "daily" ? Math.min(untilReset, refreshInterval) : untilReset);
      } catch {
        if (controller.signal.aborted) return;
        setFeed((current) => ({tab, day: current?.tab === tab ? current.day : undefined, rows: [], error: true}));
        timer = window.setTimeout(loadRankings, refreshInterval);
      }
    }

    void loadRankings();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [tab]);

  const ready = feed?.tab === tab;
  const previous = tab === "previous";
  const displayDay = feed?.tab === "daily" ? feed.day ?? day : day;
  return <section className="rankings-page">
    <div className="section-heading"><div><h1>Rankings</h1><p>{previous
      ? "Results from the original five-match league and its scoring system."
      : `Most wins ranks first. Team rating out of ${teamScale} breaks ties.`}</p></div></div>
    <div className="panel rankings-panel">
      <div className="mode-bar">
        <div className="segments" aria-label="Leaderboard period">
          <button aria-pressed={tab === "daily"} onClick={() => setTab("daily")}><CalendarDays size={16} /> Daily</button>
          <button aria-pressed={tab === "all"} onClick={() => setTab("all")}><Trophy size={16} /> All-time</button>
          <button aria-pressed={previous} onClick={() => setTab("previous")}><Archive size={16} /> Previous format</button>
        </div>
        {tab === "daily" && <time className="deadline" dateTime={displayDay}>{dateLabel.format(new Date(`${displayDay}T12:00:00+05:30`))}</time>}
      </div>
      {!ready ? <p className="inline-empty" role="status">Loading rankings…</p>
        : feed.error ? <p className="inline-empty" role="alert">Rankings couldn’t load. Retrying shortly.</p>
          : !feed.rows.length ? <RankingEmpty view={tab} />
            : <div className="table-scroll"><table className="ranking-table">
              <thead><tr><th>Rank</th><th>Team</th><th>Total wins</th>{!previous && <th>League wins</th>}
                <th>{previous ? "Avg. points" : `Team rating /${teamScale}`}</th><th>Finish</th></tr></thead>
              <tbody>{feed.rows.map((row, index) => <tr key={`${row.day}-${index}`} className={row.mine ? "your-team-row" : undefined}>
                <td><strong>#{row.rank}</strong></td>
                <th>{row.lineup ? <details><summary>{row.name}</summary><ol>{row.lineup.map((p) =>
                  <li key={p.name}>{p.name}{p.captain && " (C)"}{p.keeper && " (WK)"}</li>)}</ol></details> : row.name}
                  {row.mine && <small className="captain-tag">Your XI</small>}</th>
                <td><strong>{row.wins}</strong></td>{!previous && <td>{row.leagueWins ?? "–"}</td>}
                <td className="rating-cell">{(previous ? row.legacyPoints : row.teamRating)?.toFixed(1) ?? "–"}</td><td>{row.stage}</td>
              </tr>)}</tbody>
            </table></div>}
    </div>
  </section>;
}

function RankingEmpty({view}: {view: RankingView}) {
  const details = {
    daily: ["The table is open", "Submit your XI to set the first score today."],
    all: ["No archived teams", "Completed daily runs appear here after midnight IST."],
    previous: ["No previous-format teams", "This archive lists entries from the original five-match league."],
  };
  return <div className="completed ranking-empty"><Users size={34} /><h2>{details[view][0]}</h2>
    <p>{details[view][1]}</p>
    <Link className="primary" href="/daily">Open Daily Draft</Link></div>;
}
