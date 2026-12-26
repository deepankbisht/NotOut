# Style lock: NotOut

Updated 2026-12-25 after user feedback. Source: user's sports reference video and explicit rejection of cream, green, and the previous UI.

## Confirmed direction

- User kept the cinematic cricket imagery.
- User rejected the cream and green palette.
- User requested replacement of the previous UI throughout the site. This supersedes the earlier home-only first pass.
- Black/graphite/white/yellow implementation is pending final visual review; no approval of that palette is fabricated.

## Palette and contract

Dark: background #101010; surface #181818; card #242424; text #f4f4f4; muted #b8b8b8; primary #ffc520; label on primary #101010. Decorative rules #303030; functional control border #777777. Home's draft-selection surface #181818.

Light companion: background #f4f4f4; surface #ffffff; card #e8e8e8; text #101010; muted #555555; text accent #5b4700; primary action fill remains yellow with dark labels. Functional border #888888. Hero, roll stage, broadcast scoreboard, and XI strength remain dark in both themes.

The runtime theme switch and cookie still work, now labeled Light mode and Dark mode. Internal theme identifiers remain compatible with existing saves.

Machine-computed full color contracts: `references/contrast-dark.txt`, `references/contrast-light.txt`.
- Text-safe: white/muted/yellow on dark backgrounds and surfaces; black label on yellow; dark and muted text on white/light surfaces; dark ochre links on white.
- Functional control outlines are distinct from decorative rules and verified separately.
- No yellow body text on white. State remains indicated by labels, semantic attributes, and focus outlines as well as color.
- Hero and broadcast text sit on darkened areas; browser automated contrast checks cover both themes and mobile.

## Typography, shape, spacing

DM Sans Variable is the sole family. Display 800–900, uppercase, letter-spacing -.055 to -.075em; body 400–650. Original serif and condensed fonts removed. Hero 49–122px, line-height 1. Page mastheads 32–80px. Dense table labels 10–12px, body/table copy 12–16px. The brand is a newly drawn wicket mark with a bold uppercase wordmark, following the user's request to replace the prior UI.

Flat panels and ruled rows; 0px panel corners, 3px control radius, no decorative shadows. 4px spacing base. Common scale 8/12/16/20/24/28/32/40/48/64/72/80/96/112/128. Home gutter 20–80px. App content gutter 14–32px. Desktop panel gap 24px; dense padding 12–24px; home showcase padding 24px. Supporting content pages use an editorial index rather than the previous card grid.

## Structure and components

Home: Poster Fold, H3 original photographic opening; ruled mode selection and a new eleven-place blueprint; real tournament facts; live rankings and archive; large closing invitation. N2 compact horizontal navigation, new masthead footer.

App screens: N5 desktop side rail from 1200px, horizontal mobile navigation; new page mastheads, underline tabs, monochrome data rows and yellow interaction cues. The existing handlers, links, filters, drag controls and semantic structure are retained.

Draft: roster workspace with a new batting-card lineup replacing the old field graphic. Solo roll stage uses a cricket photograph. Match: broadcast scoreboard over subdued cricket imagery with delivery cells and scorebook tables. Rankings: editorial table and filter toolbar. Archive: photographic masthead, large year index, neutral record/scorecard panels. About/help: editorial ruled sections. PNG team card: same neutral palette, typography and wicket mark.

The previous field illustration component is removed. Club colors remain only as factual franchise identifiers, not the site palette. Red remains for errors and wickets.

## Assets and motion

`public/images/cricket-hero.webp`: original fictional scene generated with built-in imagegen, kept at the user's request. Full prompt and method in `assets.md`. Not a named player or actual IPL match.

`public/images/cricket-stadium-1.jpg`: CC0 source photo from WordPress Photos, source in `assets.md` and CSS. Assets ship in standalone releases via `scripts/package-server.mjs`; image loads are asserted by browser and release tests.

Lucide is the sole icon family; GSAP/ScrollTrigger the sole motion engine. React/plain CSS, reusing functional primitives from this repo; no incompatible Tailwind registry installation. Home: one-time 600ms entrance, 1.2s photo settle, subtle photo scroll movement. App: 220ms heading transition. Controls respond in 160–180ms. Reduced-motion queries disable spatial motion; GSAP cleanup reverts effects on navigation.

## Memory and avoid list

Project decisions in `decisions.log`; original palette rejection and imagery acceptance are resolved. Updated full-site palette remains pending review. No global profile promotion: these are project-specific choices.

Avoid: cream or green surfaces, previous ball logo, old serif typography, old field illustration, rounded cards, generic gradients, fake scores, invented testimonials, autoplay music/video, and replacement of game/storage logic.

## Motion revision: reference-video choreography

User requested smooth animation matching the supplied video. The 7–17s window was re-inspected: curved sweep at 7–11s, masked typography at 9s, horizontal sports sequence at 13–17s. Those devices now drive the home experience, keeping the user's black/graphite/yellow color override.

- Masked two-line hero entrance (950ms, 120ms stagger), image settle (1.8s), baseline draw (1s).
- Scroll-linked hero image drift and copy lift, with 600–800ms scrub catch-up.
- Curved section handoff, staggered draft choices and blueprint slots.
- Three-chapter cricket journey: draft, captain, compete. Desktop at >=1000px wide and >=650px high uses a pinned horizontal track, driven by ordinary vertical scroll; all other screens retain a vertical story. No wheel interception or smooth-scroll dependency.
- Live mode preview copy transitions in 220ms; links update immediately.
- Lower sections reveal as they enter, archive image has a small scroll drift.
- Shared app headings move 14px over 280ms without fading, preserving text contrast during navigation.
- Reduced motion: no spatial animation, pin, parallax, or curved wipe. JavaScript disabled: all story chapters remain vertically readable. Runtime resize and navigation remove pin spacers and inline transforms through GSAP context cleanup.
- Audit medium `origin-center` on the section curve is intentional: this is a full-width elliptical section transition anchored at its bottom center, not a popover or menu.


## Current override: blue theme and more visible landing motion

The user explicitly requested blue and more animation after the first motion pass. This supersedes the previous yellow accent and neutral-only dark surfaces.

Current dark tokens: background #081222, surface #101f35, card #182b45, primary #78b7ff, hover #a6d1ff, text #f4f4f4, muted #b8b8b8. Light-mode links #1859be and #103f8b. Primary blue fills retain dark labels. Updated pairing matrices: `references/contrast-blue-dark.txt` and `references/contrast-blue-light.txt`.

The existing cricket imagery is unchanged. The ball-flight overlay is a decorative original vector animation, with no fabricated speeds or match data. The ribbon repeats real game actions. The hero flight and ribbon loop only while visible; blueprint slots scan while the preview is visible; story visuals scale/rotate into place and lower-page facts/headlines enter separately. All animation uses the existing GSAP dependency plus its bundled MotionPathPlugin. A visible Pause motion / Resume motion button reverts and reinstates the page choreography. Reduced-motion mode suppresses continuous loops and the motion toggle, retaining readable content. The old curved boundary is now replaced by the blue moving ribbon at the hero handoff.

Project palette preference is explicitly user-directed. More-motion choreography remains pending review; no personal taste profile changed.
