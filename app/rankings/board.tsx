"use client";

import Link from "next/link";
import {useEffect, useState} from "react";
import {CalendarDays, Trophy, Users} from "lucide-react";
import type {Ranking} from "../../lib/leaderboard";

const dateLabel = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium", timeZone: "Asia/Kolkata"});

export function Rankings({day}: {day: string}) {
  const [tab, setTab] = useState<"daily" | "all">("daily");
  const [feed, setFeed] = useState<{tab: "daily" | "all"; rows: Ranking[]; error: boolean}>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/game?rankings=${tab}`, {signal: controller.signal}).then(async (response) => {
      if (!response.ok) throw new Error("Leaderboard unavailable");
      setFeed({tab, rows: (await response.json()).rankings, error: false});
    }).catch(() => {
      if (!controller.signal.aborted) setFeed({tab, rows: [], error: true});
    });
    return () => controller.abort();
  }, [tab]);

  const ready = feed?.tab === tab;
  return <section className="rankings-page">
    <div className="section-heading"><div><h1>Rankings</h1><p>Teams rank by tournament finish, then average match points.</p></div></div>
    <div className="panel rankings-panel">
      <div className="mode-bar">
        <div className="segments" aria-label="Leaderboard period">
          <button aria-pressed={tab === "daily"} onClick={() => setTab("daily")}><CalendarDays size={16} /> Daily</button>
          <button aria-pressed={tab === "all"} onClick={() => setTab("all")}><Trophy size={16} /> All-time</button>
        </div>
        {tab === "daily" && <span className="deadline">{dateLabel.format(new Date(day + "T12:00:00+05:30"))}</span>}
      </div>
      {!ready ? <p className="inline-empty" role="status">Loading rankings…</p>
        : feed.error ? <p className="inline-empty" role="alert">Rankings couldn’t load. Please refresh to try again.</p>
          : !feed.rows.length ? <RankingEmpty allTime={tab === "all"} />
            : <div className="table-scroll"><table className="ranking-table">
              <thead><tr><th>Rank</th><th>Team</th><th>Finish</th><th>Wins</th><th>Avg. points</th></tr></thead>
              <tbody>{feed.rows.map((row, index) => <tr key={`${row.day}-${index}`}>
                <td><strong>#{row.rank}</strong></td>
                <th>{row.lineup ? <details><summary>{row.name}</summary><ol>{row.lineup.map((p) =>
                  <li key={p.name}>{p.name}{p.captain && " (C)"}{p.keeper && " (WK)"}</li>)}</ol></details> : row.name}
                  {row.mine && <small className="captain-tag">Your XI</small>}</th>
                <td>{row.stage}</td><td>{row.wins}</td><td>{row.points.toFixed(1)}</td>
              </tr>)}</tbody>
            </table></div>}
    </div>
  </section>;
}

function RankingEmpty({allTime}: {allTime: boolean}) {
  return <div className="completed ranking-empty"><Users size={34} /><h2>{allTime ? "No archived teams" : "The table is open"}</h2>
    <p>{allTime ? "Completed daily runs appear here after midnight IST." : "Submit your XI to set the first score today."}</p>
    <Link className="primary" href="/#draft-pool">Open draft room</Link></div>;
}
