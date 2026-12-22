"use client";

import Link from "next/link";
import {useEffect, useRef, useState} from "react";
import {ArrowRight, ArrowUpRight, CalendarDays, Dices, Swords, UsersRound} from "lucide-react";
import {CricketField} from "./cricket-field";

export function GameModes({seasons, squads}: {seasons: number; squads: number}) {
  const modes = [
    {href: "/play", name: "Solo Draft", Icon: Dices, action: "Start solo draft",
      text: "Roll a new squad for every pick.", detail: "Choose Classic or hide the ratings in Blind."},
    {href: "/daily", name: "Daily Draft", Icon: CalendarDays, action: "Play daily draft",
      text: "One ranked attempt. Same draw for everyone.", detail: "Compete on the daily and all-time boards."},
    {href: "/free", name: "Free Draft", Icon: UsersRound, action: "Start free draft",
      text: `Pick any player from ${squads} IPL squads.`, detail: "Choose a franchise and season for each pick."},
    {href: "/free?invite=1", name: "Challenge a friend", Icon: Swords, action: "Build your XI",
      text: "Play a single T20 against their XI.", detail: "Pick your team and send a challenge link to a friend."},
  ];
  const [preview, setPreview] = useState(0);
  const hoverTimer = useRef<number>(undefined);
  const cancelHover = () => window.clearTimeout(hoverTimer.current);
  useEffect(() => cancelHover, []);

  // Wait for the pointer to settle, even on a slow trip across other rows to the start link.
  function previewOnHover(index: number) {
    cancelHover();
    if (index !== preview) hoverTimer.current = window.setTimeout(() => setPreview(index), 100);
  }

  const active = modes[preview];
  return <div className="home-game">
    <div className="home-copy">
      <p className="eyebrow">IPL draft simulator <span>2008–2026</span></p>
      <h1>Build your <em>IPL XI.</em></h1>
      <p>Pick players from {seasons} seasons, name a captain and take your team to the final.</p>
    </div>
    <section className="home-play" aria-label="Game modes">
      {modes.map(({href, name, Icon, text}, index) => <Link key={href} className="mode-row" href={href}
        data-preview={index === preview}
        onFocus={() => { cancelHover(); setPreview(index); }}
        onMouseMove={() => previewOnHover(index)} onMouseLeave={cancelHover}>
        <span className="mode-number">0{index + 1}</span>
        <Icon className="mode-icon" size={20} />
        <strong>{name}</strong>{" "}<span className="mode-text">{text}</span>
        <ArrowUpRight className="mode-arrow" size={19} />
      </Link>)}
    </section>
    <div className="home-field">
      <div className="field-illustration"><CricketField /></div>
      <div className="mode-detail">
        <h2>{active.name}</h2>
        <p>{active.text} {active.detail}</p>
        <Link className="primary" href={active.href}>{active.action} <ArrowRight size={17} /></Link>
      </div>
    </div>
  </div>;
}
