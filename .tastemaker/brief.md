# NotOut redesign brief

## User direction

Reimagine the existing cricket website using the tastemaker workflow and inspiration from the user's reference video. Keep the cricket subject and existing functionality.

## Confirmed scope

Started with the home page. The user subsequently requested a full visual replacement throughout the site, explicitly saying not to retain the previous UI. The user authorized relevant existing browser end-to-end tests on 2026-12-25.

## Reference status

The reference video was supplied at `1e0d42b41a565d6d0fb6a95d7c00a7c7.mp4` (local reference video, not distributed) and inspected on 2026-12-25. The implemented home-page direction is recorded in `style-lock.md` and awaits user review.

## Initial implementation surface

- `app/page.tsx`: home composition, tournament rules, rankings preview, archive preview.
- `app/game-modes.tsx`: introduction and links to Solo Draft, Daily Draft, Free Draft, and Challenge a friend.
- `app/home.css`: responsive home layout.
- Shared chrome and tokens may need coordinated changes after the direction is chosen.

## Functionality to retain

- All four game-mode destinations, including the friend invitation query parameter.
- Daily and all-time ranking preview and full-ranking navigation.
- Archive season links and full archive navigation.
- Tournament facts derived from existing rules and archive data.
- Theme switching and cookie persistence.
- Accessible navigation, keyboard focus, reduced motion, and mobile layouts.
- Existing game, simulation, ranking, storage, sharing, and archive behavior.

## Surface classification

- Home: product entry page with game selection and live data previews.
- Draft and match: interactive app screens.
- Rankings and archive: data views.
- Help and about: supporting content pages.

## Evidence gathered

The existing home page was inspected in the running local app on 2026-12-25. It currently uses a muted dark green palette, serif introduction, line illustration of a cricket field, four linked game-mode rows, rankings preview, and archive preview. The source separates UI from game logic, allowing a visual redesign without replacing the simulation or persistence implementation.

## Feedback incorporated

The user kept the imagery and rejected cream and green. The implementation now uses a neutral black/graphite/white system with yellow actions throughout home, drafting, live matches, rankings, archives, supporting content and downloadable team cards. The old ball logo, field illustration and serif/condensed typography were replaced.
