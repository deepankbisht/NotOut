"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {gsap} from "gsap";
import {Pause, Play} from "lucide-react";
import {MotionPathPlugin} from "gsap/MotionPathPlugin";
import {ScrollTrigger} from "gsap/ScrollTrigger";

export function PageMotion({children}: {children: ReactNode}) {
  const path = usePathname();
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger, MotionPathPlugin);
    if (paused) return;
    const media = gsap.matchMedia();
    const select = gsap.utils.selector(root);
    media.add({motion: "(prefers-reduced-motion: no-preference)", desktop: "(min-width: 1000px) and (min-height: 650px)"}, context => {
      if (!context.conditions?.motion) return;
      if (path !== "/") {
        const headings = select("main > .draft-masthead, main > .section-heading, .board-hero");
        if (headings.length) gsap.from(headings, {y: 14, duration: .28, ease: "power3.out", clearProps: "all"});
        return;
      }
      const hero = select(".cricket-hero")[0];
      if (!hero) return;
      // A campaign entrance: reveal each line from its baseline, then settle the image.
      const entrance = gsap.timeline({defaults: {ease: "power3.out"}});
      entrance.from(select(".hero-kicker"), {y: 12, opacity: 0, duration: .5})
        .from(select(".motion-line > span"), {yPercent: 110, rotate: 2, duration: .95, stagger: .12, clearProps: "transform"}, .12)
        .from(select(".hero-lede, .hero-copy .hero-start"), {y: 22, opacity: 0, duration: .65, stagger: .1, clearProps: "all"}, .5)
        .from(select(".hero-baseline"), {scaleX: 0, transformOrigin: "left center", duration: 1, clearProps: "transform"}, .3);
      // Separate image wrapper properties prevent entrance/scroll tweens fighting over one transform.
      gsap.fromTo(select(".hero-image"), {scale: 1.12}, {scale: 1.02, duration: 1.8, ease: "power2.out"});
      gsap.to(select(".hero-image"), {yPercent: 15, ease: "none", scrollTrigger: {trigger: hero, start: "top top", end: "bottom top", scrub: .8}});
      gsap.to(select(".hero-copy"), {y: -70, opacity: .15, ease: "none", scrollTrigger: {trigger: hero, start: "top top", end: "bottom 20%", scrub: .6}});
      select("[data-home-reveal]").forEach(element => {
        gsap.from(element, {y: 36, opacity: 0, duration: .75, ease: "power3.out", clearProps: "all",
          scrollTrigger: {trigger: element, start: "top 92%", once: true}});
      });
      gsap.from(select(".mode-row"), {y: 24, opacity: 0, duration: .55, stagger: .09, ease: "power3.out", clearProps: "all",
        scrollTrigger: {trigger: ".home-play", start: "top 90%", once: true}});
      gsap.from(select(".blueprint-slots > span"), {y: 14, opacity: 0, duration: .3, stagger: .035, clearProps: "all",
        scrollTrigger: {trigger: ".draft-blueprint", start: "top 90%", once: true}});
      // These continuous cues keep the first screen alive; the visible pause control reverts them all.
      const flightPath = root.current?.querySelector<SVGPathElement>(".flight-trace");
      if (flightPath) {
        const length = flightPath.getTotalLength();
        gsap.set(flightPath, {strokeDasharray: length, strokeDashoffset: length});
        gsap.set(select(".flight-ball"), {opacity: 1});
        gsap.timeline({repeat: -1, repeatDelay: 1.2, delay: .8, scrollTrigger: {trigger: hero, start: "top bottom", end: "bottom top", toggleActions: "play pause resume pause"}})
          .to(flightPath, {strokeDashoffset: 0, duration: 2.8, ease: "power1.inOut"}, 0)
          .to(select(".flight-ball"), {motionPath: {path: flightPath, align: flightPath, alignOrigin: [.5, .5]}, duration: 2.8, ease: "power1.inOut"}, 0)
          .to(select(".hero-flight"), {opacity: 0, duration: .45}, 3.3)
          .set(select(".hero-flight"), {opacity: 1}, 4);
      }
      gsap.to(select(".ribbon-track"), {xPercent: -50, duration: 22, ease: "none", repeat: -1, scrollTrigger: {trigger: ".cricket-ribbon", start: "top bottom", end: "bottom top", toggleActions: "play pause resume pause"}});
      const slots = select(".blueprint-slots > span");
      const scan = gsap.timeline({repeat: -1, repeatDelay: .8, scrollTrigger: {trigger: ".home-field", start: "top bottom", end: "bottom top", toggleActions: "play pause resume pause"}});
      slots.forEach(slot => scan.to(slot, {y: -7, duration: .16}).to(slot, {y: 0, duration: .22}));
      select(".home-notes li").forEach((item, index) => gsap.from(item, {y: 50, duration: .8, delay: index * .12, clearProps: "transform", ease: "power3.out", scrollTrigger: {trigger: ".home-notes", start: "top 85%", once: true}}));
      select(".home-dashboard h2, .home-close h2").forEach(heading => gsap.from(heading, {x: -32, duration: .9, clearProps: "transform", ease: "power3.out", scrollTrigger: {trigger: heading, start: "top 90%", once: true}}));
      const journey = select(".draft-journey")[0];
      const panels = select(".journey-panel");
      if (journey && context.conditions.desktop) {
        // The reference's horizontal sports story, using normal vertical scrolling (no wheel interception).
        gsap.set(journey, {attr: {"data-story-motion": "true"}});
        const track = select(".journey-track")[0];
        const story = gsap.timeline({scrollTrigger: {trigger: journey, start: "top top", end: () => "+=" + window.innerWidth * 2,
          pin: select(".journey-stage")[0], scrub: .8, invalidateOnRefresh: true, anticipatePin: 1}});
        story.to(track, {x: () => -(track.scrollWidth - track.parentElement!.clientWidth), duration: 2, ease: "none"}, 0)
          .fromTo(select(".journey-meter i"), {scaleX: 0}, {scaleX: 1, duration: 2, ease: "none"}, 0);
        panels.forEach(panel => {
          gsap.from(panel.querySelectorAll(".journey-photo, .journey-captain, .journey-trophy"), {scale: .84, rotate: 3, ease: "none", scrollTrigger: {trigger: panel, containerAnimation: story, start: "left 95%", end: "left 15%", scrub: true}});
          gsap.from(panel.querySelectorAll(".journey-copy > *"), {y: 32, stagger: .08, duration: .5,
            scrollTrigger: {trigger: panel, containerAnimation: story, start: "left 85%", end: "left 35%", scrub: true}});
        });
      } else {
        panels.forEach(panel => gsap.from(panel, {y: 28, opacity: 0, duration: .6, clearProps: "all",
          scrollTrigger: {trigger: panel, start: "top 92%", once: true}}));
      }
      gsap.fromTo(select(".archive-photo img"), {yPercent: -8, scale: 1.16}, {yPercent: 8, ease: "none",
        scrollTrigger: {trigger: ".archive-photo", start: "top bottom", end: "bottom top", scrub: .8}});
    }, root);
    // Refresh after font metrics settle; the guard prevents work after client navigation.
    let active = true;
    void document.fonts.ready.then(() => { if (active) ScrollTrigger.refresh(); });
    return () => { active = false; media.revert(); };
  }, [path, paused]);
  return <div ref={root} data-animations-paused={paused}>{children}{path === "/" &&
    <button className="motion-toggle" onClick={() => setPaused(value => !value)} aria-pressed={paused}
      aria-label={paused ? "Resume animations" : "Pause animations"} title={paused ? "Resume animations" : "Pause animations"}>
      {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}<span>{paused ? "Resume animations" : "Pause animations"}</span>
    </button>}</div>;
}
