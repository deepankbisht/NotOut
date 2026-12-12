"use client";

import {useEffect, useRef, useState, type CSSProperties} from "react";
import {
  ArrowDown, ArrowUp, BarChart3, CalendarDays, Check, ChevronDown, ChevronsUpDown, CircleHelp,
  Clock3, Dices, Flag, Globe2, Grip, ListOrdered, Plus, RotateCcw, Shield, Sparkles, Target, Trophy,
  Users, X, Zap,
} from "lucide-react";
import {
  budget, canBowl, clubColors, completeDraft, draftSquads, maxOverseas, playersById, roleNames, roles,
  validateLineup, type Lineup, type Mode, type Player, type Role, type Squad,
} from "../lib/draft";
import type {Ranking} from "../lib/leaderboard";
import type {RunResult} from "../lib/simulation";

type Challenge = {day: string; closesAt: number};
type Page = "draft" | "results" | "rankings";
const emptyLineup: Lineup = {ids: [], captain: "", keeper: "", name: "My IPL XI"};
const dateLabel = new Intl.DateTimeFormat("en-IN", {dateStyle: "medium", timeZone: "Asia/Kolkata"});
const initials = (name: string) => name.split(" ").slice(0, 2).map((part) => part[0]).join("");
const cricketOvers = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

function TeamMark({short}: {short: Squad["short"]}) {
  return <span className="team-mark" style={{"--club": clubColors[short]} as CSSProperties}>
    <Shield size={20} strokeWidth={1.8} aria-hidden />{short}
  </span>;
}

function readDraft(mode: Mode, day: string): Lineup {
  try {
    const raw = localStorage.getItem(`cricket-draft:${mode}:${mode === "daily" ? day : "open"}`);
    const saved = raw ? JSON.parse(raw) as Lineup : emptyLineup;
    if (Array.isArray(saved.ids) && saved.ids.every((id) => playersById.has(id))) return saved;
  } catch {
    // The draft can still be played in browsers with storage disabled.
  }
  return emptyLineup;
}

function Countdown({until}: {until: number}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  if (now === null) return <span className="countdown-value">00h 00m 00s</span>;
  const remaining = Math.max(0, Math.floor((until - now) / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  return <span className="countdown-value">
    {pad(Math.floor(remaining / 3600))}h {pad(Math.floor(remaining / 60) % 60)}m {pad(remaining % 60)}s
  </span>;
}

export function CricketApp({initialChallenge}: {initialChallenge: Challenge}) {
  const [challenge, setChallenge] = useState(initialChallenge);
  const [page, setPage] = useState<Page>("draft");
  const [mode, setMode] = useState<Mode>("daily");
  const [squadId, setSquadId] = useState(() => draftSquads("daily", initialChallenge.day)[0].id);
  const [role, setRole] = useState<Role | "all">("all");
  const [lineup, setLineup] = useState(emptyLineup);
  const [dailyResult, setDailyResult] = useState<RunResult | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rulesDialog = useRef<HTMLDialogElement>(null);
  const lineupPanel = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    setLineup(readDraft("daily", initialChallenge.day));
    fetch("/api/game").then(async (response) => {
      if (!response.ok) throw new Error("Unable to load the daily challenge.");
      const data = await response.json();
      if (!active) return;
      setChallenge(data.challenge);
      setDailyResult(data.result);
      if (data.challenge.day !== initialChallenge.day) {
        setLineup(readDraft("daily", data.challenge.day));
        setSquadId(draftSquads("daily", data.challenge.day)[0].id);
      }
    }).catch(() => {
      if (active) setMessage("Couldn’t load your daily result. Refresh to reconnect.");
    }).finally(() => {
      if (active) setReady(true);
    });
    return () => { active = false; };
  }, [initialChallenge.day]);

  useEffect(() => {
    const timer = setTimeout(() => window.location.reload(), Math.max(0, challenge.closesAt - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [challenge.closesAt]);

  const pool = draftSquads(mode, challenge.day);
  const squad = pool.find((item) => item.id === squadId) ?? pool[0];
  const picked = lineup.ids.map((id) => playersById.get(id)!);
  const credits = budget - picked.reduce((total, player) => total + player.cost, 0);
  const overseas = picked.filter((player) => player.overseas).length;
  const issue = validateLineup(lineup, mode, challenge.day);
  const locked = mode === "daily" && Boolean(dailyResult);

  function navigate(destination: Page) {
    setPage(destination);
    window.scrollTo({top: 0, behavior: "instant"});
  }

  function save(next: Lineup) {
    setLineup(next);
    setMessage("");
    try {
      localStorage.setItem(`cricket-draft:${mode}:${mode === "daily" ? challenge.day : "open"}`, JSON.stringify(next));
    } catch {
      // Saving to server is still available when local storage is blocked.
    }
  }

  function switchMode(next: Mode) {
    if (mode === next) return;
    setMode(next);
    const nextPool = draftSquads(next, challenge.day);
    if (!nextPool.some((item) => item.id === squadId)) setSquadId(nextPool[0].id);
    setLineup(readDraft(next, challenge.day));
    setRole("all");
    setMessage("");
  }

  function togglePlayer(player: Player) {
    if (locked) return;
    if (lineup.ids.includes(player.id)) {
      const ids = lineup.ids.filter((id) => id !== player.id);
      const keeper = lineup.keeper === player.id
        ? ids.find((id) => playersById.get(id)?.role === "WK") ?? "" : lineup.keeper;
      save({...lineup, ids, keeper, captain: lineup.captain === player.id ? "" : lineup.captain});
    } else {
      save({
        ...lineup, ids: [...lineup.ids, player.id],
        keeper: lineup.keeper || (player.role === "WK" ? player.id : ""),
      });
    }
  }

  function move(index: number, direction: -1 | 1) {
    const other = index + direction;
    if (other < 0 || other >= lineup.ids.length) return;
    const ids = [...lineup.ids];
    [ids[index], ids[other]] = [ids[other], ids[index]];
    save({...lineup, ids});
  }

  function quickFill() {
    const players = completeDraft(picked, pool);
    if (!players) {
      setMessage("This XI needs more room for a keeper, bowlers, or credits. Remove a pick and try again.");
      return;
    }
    save({
      ...lineup, ids: players.map((player) => player.id),
      keeper: lineup.keeper || players.find((player) => player.role === "WK")!.id,
    });
  }

  function openDailyResult() {
    if (dailyResult) {
      setResult(dailyResult);
      navigate("results");
    }
  }

  async function simulate() {
    if (issue || playing || !ready) return;
    setConfirm(false);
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
      setResult(data.result);
      navigate("results");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The simulation couldn’t finish.");
    } finally {
      setPlaying(false);
    }
  }

  const currentRoster = squad.players.filter((player) => role === "all" || player.role === role);

  return <>
    <header className="site-header">
      <div className="header-inner">
        <button type="button" className="wordmark" onClick={() => navigate("draft")}>
          <span className="brand-icon"><Zap size={20} fill="currentColor" strokeWidth={2.5} /></span>
          <span>100<span className="brand-x">x</span>Cricket</span>
        </button>
        <nav aria-label="Main navigation">
          <button aria-current={page === "draft" ? "page" : undefined} onClick={() => navigate("draft")}>
            <Grip size={16} /> <span>Draft room</span>
          </button>
          {result && <button aria-current={page === "results" ? "page" : undefined} onClick={() => navigate("results")}>
            <BarChart3 size={16} /> <span>Results</span>
          </button>}
          <button aria-current={page === "rankings" ? "page" : undefined} onClick={() => navigate("rankings")}>
            <Trophy size={16} /> <span>Rankings</span>
          </button>
        </nav>
        <button className="quiet help-button" type="button" aria-label="How to play" onClick={() => rulesDialog.current?.showModal()}>
          <CircleHelp size={17} /><span>How to play</span>
        </button>
      </div>
    </header>

    <main className="shell">
      {page === "draft" && <>
        <section className="hero" aria-labelledby="game-title">
          <div className="hero-content">
            <p className="hero-label"><span className="live-dot" /> IPL DRAFT SIMULATOR</p>
            <h1 id="game-title">Build your <em>IPL XI.</em></h1>
            <p>Draft from real IPL seasons, name your captain, and take your team to the final.</p>
            {locked ? <button className="primary" onClick={openDailyResult}><BarChart3 size={17} /> View your result</button>
              : <button className="primary" onClick={() => document.getElementById("draft-pool")?.scrollIntoView({behavior: "smooth"})}>
                <Zap size={17} fill="currentColor" /> {picked.length ? "Continue drafting" : "Start drafting"}
              </button>}
          </div>
          <div className="hero-footnote"><Target size={15} /> The goal <strong>Win the IPL final</strong></div>
        </section>

        <div className="mode-bar">
          <div className="segments" aria-label="Game mode">
            <button aria-pressed={mode === "daily"} onClick={() => switchMode("daily")}><CalendarDays size={16} /> Daily draft</button>
            <button aria-pressed={mode === "practice"} onClick={() => switchMode("practice")}><Dices size={16} /> Practice</button>
          </div>
          {mode === "daily"
            ? <div className="deadline"><Clock3 size={16} /><span>Resets in</span><Countdown until={challenge.closesAt} /></div>
            : <div className="deadline"><Dices size={16} /><span>Unlimited practice runs</span></div>}
        </div>

        {locked ? <section className="panel completed">
          <Trophy size={34} />
          <h2>Today’s XI is locked</h2>
          <p>See your scorecards or switch to practice for another run.</p>
          <button className="primary" onClick={openDailyResult}>View your result</button>
        </section> : <div className="draft-layout">
          <section id="draft-pool" className="panel draft-panel">
            <div className="section-heading">
              <div><h2>Draft pool</h2><p>Choose a franchise and season or roll a different squad.</p></div>
              <button className="outline roll" onClick={() => {
                const offset = mode === "daily" ? 1 : 1 + Math.floor(Math.random() * (pool.length - 1));
                setSquadId(pool[(pool.indexOf(squad) + offset) % pool.length].id);
                setRole("all");
              }}><Dices size={18} /> Roll squad</button>
            </div>
            <div className="squad-banner" style={{"--club": clubColors[squad.short]} as CSSProperties}>
              <TeamMark short={squad.short} />
              <div className="squad-title"><strong>{squad.club}</strong><span>{squad.year} IPL season</span></div>
              <label className="squad-select">
                <span className="visually-hidden">Franchise and season</span>
                <select value={squad.id} onChange={(event) => {setSquadId(event.target.value); setRole("all");}}>
                  {[...new Set(pool.map((option) => option.year))].sort().reverse().map((year) => <optgroup key={year} label={String(year)}>
                    {pool.filter((option) => option.year === year).map((option) =>
                      <option key={option.id} value={option.id}>{option.club} {option.year}</option>)}
                  </optgroup>)}
                </select>
                <ChevronsUpDown size={16} />
              </label>
            </div>
            <div className="roster-tools">
              <div className="filters" aria-label="Filter by player role">
                <button aria-pressed={role === "all"} onClick={() => setRole("all")}>All players</button>
                {roles.map((item) => <button key={item} aria-pressed={role === item} onClick={() => setRole(item)} title={roleNames[item]}>{item}</button>)}
              </div>
              <span className="roster-count">{currentRoster.length} players</span>
            </div>
            {currentRoster.length > 0 ? <div className="player-grid">
              {currentRoster.map((player) => {
                const selected = lineup.ids.includes(player.id);
                const unavailable = picked.some((item) => item.person === player.person) ? "Already drafted another season"
                  : lineup.ids.length >= 11 ? "Your XI is full" : player.cost > credits ? "Insufficient credits"
                    : player.overseas && overseas === maxOverseas ? "Overseas limit reached" : "";
                return <PlayerCard key={player.id} player={player} selected={selected} unavailable={unavailable}
                  onToggle={() => togglePlayer(player)} />;
              })}
            </div> : <p className="inline-empty">This squad has no {role === "all" ? "available players" : roleNames[role].toLowerCase() + " cards"}.</p>}
          </section>

          <aside className="panel lineup-panel" id="lineup" ref={lineupPanel}>
            <div className="section-heading">
              <div><h2>Your playing XI</h2><p>Set your batting order and captain.</p></div>
              <div className="lineup-counter"><strong>{picked.length}</strong><span> / 11</span></div>
            </div>
            <div className="lineup-credits">
              <span><Zap size={15} /> <strong>{credits}</strong> credits left</span>
              <span><Globe2 size={15} /> <strong>{overseas} / 4</strong> overseas</span>
            </div>
            <div className="role-counts">
              {roles.map((item) => <span key={item} title={roleNames[item]}><strong>{picked.filter((player) => player.role === item).length}</strong>{item}</span>)}
            </div>
            {picked.length ? <ol className="batting-order">
              {picked.map((player, index) => <li key={player.id}>
                <span className="batting-position">{index + 1}</span>
                <div className="batting-player">
                  <strong>{player.name}</strong>
                  <span>{player.club} {player.year} · {player.role} {lineup.keeper === player.id && "· Keeping"}</span>
                </div>
                <button className="icon-action captain-toggle" title="Appoint captain" aria-label={`Appoint ${player.name} captain`}
                  aria-pressed={lineup.captain === player.id} onClick={() => save({...lineup, captain: player.id})}>C</button>
                {player.role === "WK" && <button className="icon-action keeper-toggle" title="Designate wicketkeeper"
                  aria-label={`Designate ${player.name} wicketkeeper`} aria-pressed={lineup.keeper === player.id}
                  onClick={() => save({...lineup, keeper: player.id})}>WK</button>}
                <div className="order-arrows">
                  <button className="icon-action" disabled={!index} aria-label={`Move ${player.name} up`} onClick={() => move(index, -1)}><ArrowUp size={13} /></button>
                  <button className="icon-action" disabled={index === picked.length - 1} aria-label={`Move ${player.name} down`} onClick={() => move(index, 1)}><ArrowDown size={13} /></button>
                </div>
                <button className="icon-action remove" aria-label={`Remove ${player.name}`} onClick={() => togglePlayer(player)}><X size={15} /></button>
              </li>)}
            </ol> : <div className="empty-lineup">
              <div className="pitch-mark" aria-hidden><div className="pitch"><i /><i /><i /></div></div>
              <h3>The crease is empty</h3>
              <p>Add players to build your batting order.</p>
            </div>}
            <div className="lineup-features">
              <span className={lineup.keeper ? "met" : ""}>{lineup.keeper ? <Check size={14} /> : <Shield size={14} />} Keeper</span>
              <span className={picked.filter(canBowl).length >= 5 ? "met" : ""}><Target size={14} /> {Math.min(picked.filter(canBowl).length, 5)}/5 bowling options</span>
              <span className={lineup.captain ? "met" : ""}><Flag size={14} /> Captain</span>
            </div>
            {picked.length === 11 && <label className="name-field">Team name
              <input maxLength={32} value={lineup.name} onChange={(event) => save({...lineup, name: event.target.value})} />
            </label>}
            {message && <p className="error" role="alert">{message}</p>}
            {picked.length === 11 && issue && <p className="lineup-hint">{issue}</p>}
            <button className="primary simulate" onClick={() => mode === "daily" ? setConfirm(true) : void simulate()}
              disabled={Boolean(issue) || playing || !ready}><Trophy size={17} /> {playing ? "Simulating…" : "Simulate tournament"}</button>
            <div className="lineup-actions">
              <button className="quiet" disabled={picked.length === 11} onClick={quickFill}><Sparkles size={15} /> Quick fill</button>
              {Boolean(picked.length) && <button className="quiet" onClick={() => save({...emptyLineup, name: lineup.name})}>
                <RotateCcw size={14} /> Clear XI
              </button>}
            </div>
          </aside>
        </div>}
        {!locked && <button className="mobile-review primary" onClick={() => lineupPanel.current?.scrollIntoView({behavior: "smooth"})}>
          <ListOrdered size={17} /> Review XI <strong>{picked.length}/11</strong>
        </button>}
      </>}

      {page === "results" && result && <Results result={result} onDraft={() => navigate("draft")} onRankings={() => navigate("rankings")} />}
      {page === "rankings" && <Rankings day={challenge.day} onDraft={() => navigate("draft")} />}
      <footer>
        <span>100xCricket</span>
        <span>Historical match data by <a href="https://cricsheet.org/licensing/" target="_blank" rel="noreferrer">Cricsheet · ODC-By 1.0</a></span>
      </footer>
    </main>

    <dialog className="dialog" ref={rulesDialog}>
      <div className="dialog-header"><h2>How to play</h2><form method="dialog"><button className="icon-action" aria-label="Close rules"><X size={20} /></button></form></div>
      <ol>
        <li>Draft 11 unique players from historical IPL squads within 100 credits.</li>
        <li>Keep a wicketkeeper, five bowling options, and at most four overseas players.</li>
        <li>Set the batting order and choose a captain who earns 1.5× performance points.</li>
        <li>Play five league matches, make the top four, and win the IPL final.</li>
      </ol>
      <p>Daily drafts lock after one run and reset at midnight IST. Practice uses all available squads.</p>
      <details>
        <summary>Match points</summary>
        <ul>
          <li>1 per batting run. Highest milestone bonus applies: 4 at 30, 8 at 50, or 16 at 100.</li>
          <li>25 per bowler wicket and 1 per dot ball.</li>
          <li>After two overs, earn 6 for economy of 6 or lower, or lose 4 at 10 or higher.</li>
          <li>8 per catch or direct-hit run-out and 12 per stumping.</li>
          <li>Your captain earns 1.5× their match points.</li>
        </ul>
      </details>
      <form method="dialog"><button className="primary">Got it</button></form>
    </dialog>

    {confirm && <ConfirmRun name={lineup.name} onCancel={() => setConfirm(false)} onConfirm={() => void simulate()} />}
  </>;
}

function ConfirmRun({name, onConfirm, onCancel}: {name: string; onConfirm: () => void; onCancel: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return <dialog className="dialog" ref={dialog} onCancel={onCancel}>
    <div className="dialog-header"><h2>Lock your daily XI?</h2><button className="icon-action" onClick={onCancel} aria-label="Cancel"><X size={20} /></button></div>
    <p>You’ll enter <strong>{name}</strong> in today’s challenge. Your batting order and captain are final once you play.</p>
    <div className="confirm-actions"><button className="outline" onClick={onCancel}>Edit XI</button>
      <button className="primary" onClick={onConfirm}><Trophy size={17} /> Lock and play</button></div>
  </dialog>;
}

function PlayerCard({player, selected, unavailable, onToggle}: {
  player: Player; selected: boolean; unavailable: string; onToggle: () => void;
}) {
  return <article className={`player-card role-${player.role.toLowerCase()} ${selected ? "picked" : ""}`}
    style={{"--club": clubColors[player.club]} as CSSProperties}>
    <div className="player-top">
      <span className="player-monogram" aria-hidden>{initials(player.name)}</span>
      <span className="player-price" title={`${player.cost} credits`}><Zap size={13} /> {player.cost}</span>
    </div>
    <h3 title={player.name}>{player.name}</h3>
    <div className="player-meta"><span className="role-badge">{roleNames[player.role]}</span>
      {player.overseas && <Globe2 size={13} aria-label="Overseas player" />}</div>
    <div className="player-bottom">
      <div><strong>{player.matches}</strong><span>MAT</span></div>
      <div><strong>{player.runs}</strong><span>RUNS</span></div>
      <div><strong>{player.wickets}</strong><span>WKTS</span></div>
      <button className="pick-button" disabled={!selected && Boolean(unavailable)} onClick={onToggle}
        title={selected ? "Remove from XI" : unavailable || "Add to XI"} aria-label={`${selected ? "Remove" : "Draft"} ${player.name}`}>
        {selected ? <Check size={17} /> : <Plus size={17} />}
      </button>
    </div>
  </article>;
}

function Results({result, onDraft, onRankings}: {result: RunResult; onDraft: () => void; onRankings: () => void}) {
  const [selected, setSelected] = useState(result.matches.length - 1);
  const match = result.matches[selected];
  const captain = playersById.get(result.lineup.captain)?.name;
  return <div className="result-page">
    <section className="result-hero">
      <div>
        <p className="hero-label"><Trophy size={17} /> TOURNAMENT RESULT</p>
        <h1>{result.stage}</h1>
        <p>{result.name} <span>·</span> {captain}, captain</p>
        <div className="result-actions"><button className="primary" onClick={onRankings}><Trophy size={16} /> Rankings</button>
          <button className="outline" onClick={onDraft}>Draft room</button></div>
      </div>
      <div className="result-metrics">
        <ResultMetric label="Matches won" value={`${result.wins}/${result.matches.length}`} />
        <ResultMetric label="Avg. points per match" value={result.averagePoints.toFixed(1)} />
      </div>
    </section>
    <div className="result-layout">
      <section className="panel match-list">
        <h2>Tournament run</h2>
        {result.matches.map((fixture, index) => <button key={`${fixture.stage}-${fixture.opponent}`}
          className="match-item" aria-pressed={index === selected} onClick={() => setSelected(index)}>
          <span><small>{fixture.stage}</small><strong>{fixture.opponent}</strong></span>
          <span className={`outcome ${fixture.result.toLowerCase()}`}>{fixture.result}</span>
        </button>)}
        <details className="standings">
          <summary>League table <ChevronDown size={15} /></summary>
          <table><thead><tr><th>Team</th><th>W</th><th>Pts</th><th>NRR</th></tr></thead>
            <tbody>{result.standings.map((entry, i) => <tr key={i}><th>{entry.team}</th><td>{entry.wins}</td>
              <td>{entry.points}</td><td>{entry.nrr.toFixed(2)}</td></tr>)}</tbody></table>
        </details>
      </section>
      <section className="panel scorecard">
        <div className="section-heading"><div><h2>Match scorecard</h2><p>{match.stage}</p></div>
          <span className={`outcome ${match.result.toLowerCase()}`}>{match.result} · {match.margin}</span></div>
        <div className="score-strip">
          <div><span>{result.name}</span><strong>{match.ours.runs}/{match.ours.wickets}</strong><small>{cricketOvers(match.ours.balls)} overs</small></div>
          <span className="versus">VS</span>
          <div><span>{match.opponent}</span><strong>{match.theirs.runs}/{match.theirs.wickets}</strong><small>{cricketOvers(match.theirs.balls)} overs</small></div>
        </div>
        <div className="table-scroll">
          <table className="performance-table">
            <thead><tr><th>Player</th><th>Batting</th><th>Bowling</th><th>Field pts</th><th>Points</th></tr></thead>
            <tbody>{match.stats.map((stat) => <tr key={stat.id}>
              <th>{stat.name} {stat.id === result.lineup.captain && <span className="captain-tag" title="Captain bonus">C</span>}</th>
              <td>{stat.faced ? `${stat.runs}${stat.out ? "" : "*"} (${stat.faced})` : "–"}</td>
              <td>{stat.balls ? `${stat.wickets}/${stat.conceded} (${cricketOvers(stat.balls)})` : "–"}</td>
              <td>{stat.points.field || "–"}</td><td title={`Batting ${stat.points.bat}, bowling ${stat.points.bowl}, fielding ${stat.points.field}, captain bonus ${stat.points.captain}`}>{stat.points.total}</td>
            </tr>)}</tbody>
            <tfoot><tr><th colSpan={4}>Team performance points</th><td>{match.points}</td></tr></tfoot>
          </table>
        </div>
      </section>
    </div>
  </div>;
}

function ResultMetric({label, value}: {label: string; value: string}) {
  return <div className="result-metric"><strong>{value}</strong><span>{label}</span></div>;
}

function Rankings({day, onDraft}: {day: string; onDraft: () => void}) {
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
          : !feed.rows.length ? <RankingEmpty allTime={tab === "all"} onDraft={onDraft} />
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

function RankingEmpty({allTime, onDraft}: {allTime: boolean; onDraft: () => void}) {
  return <div className="completed ranking-empty"><Users size={34} /><h2>{allTime ? "No archived teams" : "The table is open"}</h2>
    <p>{allTime ? "Completed daily runs appear here after midnight IST." : "Submit your XI to set the first score today."}</p>
    <button className="primary" onClick={onDraft}>Open draft room</button></div>;
}
