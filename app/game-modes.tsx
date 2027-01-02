"use client";

import Link from "next/link";
import {useEffect, useRef, useState} from "react";
import {ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, Dices, Swords, Trophy, UsersRound} from "lucide-react";

export function GameModes({seasons, squads}: {seasons: number; squads: number}) {
  const modes = [
    {href: "/play", name: "Solo Draft", Icon: Dices, action: "Start solo draft", tag: "TRUST THE DRAW",
      text: "Roll a new squad for every pick.", detail: "Choose Classic or hide the ratings in Blind."},
    {href: "/daily", name: "Daily Draft", Icon: CalendarDays, action: "Play daily draft", tag: "ONE SHOT. EVERY DAY.",
      text: "One ranked attempt. Same draw for everyone.", detail: "Compete on the daily and all-time boards."},
    {href: "/free", name: "Free Draft", Icon: UsersRound, action: "Start free draft", tag: "PRACTICE AT YOUR PACE",
      text: "Pick one player per roll or use Quick fill.", detail: `Practise with random draws from ${squads} IPL squads.`},
    {href: "/free?invite=1", name: "Challenge a friend", Icon: Swords, action: "Build your XI", tag: "SETTLE IT ON THE PITCH",
      text: "Play a single T20 against their XI.", detail: "Roll an XI and share a link. Each player gets three team or year changes."},
    {href: "/multiplayer", name: "Multiplayer", Icon: Trophy, action: "Open multiplayer", tag: "ONE ROOM. ONE CUP.",
      text: "Draft live with friends.", detail: "Play a final or a knockout cup with up to 16 teams."},
  ];
  const [preview, setPreview] = useState(0);
  const hoverTimer = useRef<number>(undefined);
  const previewX = useRef<number>(undefined);
  const detail = useRef<HTMLDivElement>(null);
  const cancelHover = () => window.clearTimeout(hoverTimer.current);
  useEffect(() => cancelHover, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = detail.current?.animate([{opacity: .4, transform: "translateY(6px)"}, {opacity: 1, transform: "translateY(0)"}],
      {duration: 220, easing: "cubic-bezier(.23, 1, .32, 1)"});
    return () => animation?.cancel();
  }, [preview]);

  function previewOnHover(index: number, x: number) {
    cancelHover();
    if (index === preview) {
      previewX.current = x;
      return;
    }
    // The path to the start button can cross several rows. Allow a longer
    // pause while travelling right, but keep vertical browsing responsive.
    const towardDetail = previewX.current !== undefined && x > previewX.current &&
      detail.current && x < detail.current.getBoundingClientRect().left;
    hoverTimer.current = window.setTimeout(() => {
      previewX.current = x;
      setPreview(index);
    }, towardDetail ? 450 : 100);
  }
  const active = modes[preview];
  return <div className="home-game">
    <section className="cricket-hero" aria-labelledby="home-title">
      {/* Original fictional cricket scene generated with the built-in imagegen tool. */}
      <img className="hero-image" src="/images/cricket-hero.webp" width="1536" height="1024"
        alt="A cricket batter follows through under the stadium floodlights" fetchPriority="high" />
      <div className="hero-shade" />
      <svg className="hero-flight" viewBox="0 0 800 500" aria-hidden="true">
        <path className="flight-guide" d="M40 420 Q360 25 740 180" />
        <path className="flight-trace" d="M40 420 Q360 25 740 180" />
        <g className="flight-ball"><circle r="9" /><path d="M-2 -7 Q-6 0 -2 7 M2 -7 Q-2 0 2 7" /></g>
        <text x="560" y="250">PLAY YOUR SHOT.</text>
      </svg>
      <div className="hero-copy">
        <p className="hero-kicker">IPL DRAFT SIMULATOR <span>2008–2026</span></p>
        <h1 id="home-title"><span className="motion-line"><span>{seasons} SEASONS.</span></span><span className="motion-line"><span>ONE XI.</span></span></h1>
        <p className="hero-lede">The players you grew up watching.<br />The team only you would pick.</p>
        <Link className="hero-start" href="/play">Draft your XI <ArrowUpRight size={19} aria-hidden="true" /></Link>
      </div>
      <div className="hero-baseline" aria-hidden="true"><span>PAST LEGENDS. NEW POSSIBILITIES.</span><span>YOUR CALL.</span></div>
      <a className="hero-scroll" href="#choose-draft"><ArrowDown size={15} aria-hidden="true" /> Choose your game</a>
    </section>
    <div className="cricket-ribbon" role="img" aria-label="Draft. Captain. Compete."><div className="ribbon-track" aria-hidden="true">{[0,1].map(copy => <span key={copy}>DRAFT YOUR XI <b>↗</b> BACK YOUR CAPTAIN <b>↗</b> PLAY THE SEASON <b>↗</b> </span>)}</div></div>
    <section id="choose-draft" className="draft-selection" aria-labelledby="draft-heading">
      <div className="draft-section-heading" data-home-reveal><p className="section-index">01 / THE DRAFT ROOM</p>
        <h2 id="draft-heading">Every great XI<br />starts with a choice.</h2>
        <p>Roll the dice. Pick your favourites. Challenge a mate.<br /> There’s more than one way to play.</p>
      </div>
      <div className="draft-selection-grid">
        <section className="home-play" aria-label="Game modes" onMouseLeave={() => {
          cancelHover();
          previewX.current = undefined;
        }}>
          {modes.map(({href, name, Icon, text}, index) => <Link key={href} className="mode-row" href={href}
            data-preview={index === preview}
            onFocus={() => { cancelHover(); previewX.current = undefined; setPreview(index); }}
            onMouseMove={event => previewOnHover(index, event.clientX)} onMouseLeave={cancelHover}>
            <span className="mode-number">0{index + 1}</span>
            <div className="mode-row-copy"><strong>{name}</strong><span className="mode-text">{text}</span></div>
            <Icon className="mode-icon" size={20} aria-hidden="true" />
            <ArrowUpRight className="mode-arrow" size={22} aria-hidden="true" />
          </Link>)}
        </section>
        <aside className="home-field" data-home-reveal aria-label="Selected draft preview">
          <div className="field-label"><span>XI BUILDER / 0{preview + 1}</span><span>11 PLACES. YOUR PICKS.</span></div>
          <div className="draft-blueprint" role="img" aria-label="Eleven places in your playing XI">
            <span className="blueprint-title" aria-hidden="true">MAKE IT<br />YOUR OWN.</span>
            <div className="blueprint-slots" aria-hidden="true">{Array.from({length: 11}, (_, index) => <span key={index}>{String(index + 1).padStart(2, "0")}</span>)}</div>
          </div>
          <div className="mode-detail" ref={detail}>
            <span className="mode-tag">{active.tag}</span><h3>{active.name}</h3>
            <p>{active.text} {active.detail}</p>
            <Link className="primary" href={active.href}>{active.action} <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </aside>
      </div>
    </section>
  </div>;
}
