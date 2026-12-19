# IPL draft game review

## What changed in 100xCricket

| Observation | Decision for this game | Where to try it |
| --- | --- | --- |
| [7a0’s draft](https://7a0.org/en) makes team shape and tactics part of the selection. | The captain chooses who bowls in each phase. Balanced, Powerplay and Death overs use the same five bowling options. The schedule changes the actual delivery matchups. | Open Bowling order in Solo, Daily or Free Draft. Swap players and check their scheduled overs. |
| [7a0 multiplayer](https://7a0.org/en/7a0-multiplayer) lets two drafted teams meet in a final. [BuildXI](https://buildxi.in/multiplayer) also describes challenges from completed seasons. | A shareable XI lets a friend build a counter-team and play one unranked T20 at any time. The same action is available for revealed teams on the leaderboard. | Choose Challenge a friend, or expand a past team in Rankings and choose Face this XI. |
| [14-0-0’s season archive](https://www.14-0-0.com/seasons) presents a team for each year. [16-0’s Hall of Fame](https://16-0game.com/hall-of-fame) gives players a benchmark. | Generate a legal Season XI from each year in our own dataset and let players face it with any other season or a custom XI. | Archive → year → Season XI → Face the XI. |
| [7a0’s result flow](https://7a0.org/en) separates viewing a campaign, replaying it and sharing its team. | A replay uses the same saved simulation. A rematch opens the draft against the same opponent with a new simulation on submission. | After a friendly, choose Replay or Set up rematch. |

The Season XI uses the existing Quick fill rules. It fills the tightest batting slots first, prioritizes higher season ratings, and uses the existing bowler preference for close selections. It is a suggested side. There is no claim of an official selection or a mathematically optimal XI.

A challenge is an editable lineup snapshot. The link holds player-season IDs, order, keeper, captain and bowling plan. The server rebuilds the opponent using its own roster and validates both teams. There is no sender identity or signed claim to a particular result. Only Daily can write a ranking. Playing against a friend does not notify them, create a live room or publish the score. Friends need access to the same hosted app. A loopback preview link only works on the host machine.

## Public route coverage

This review used public navigation, guest gameplay, help pages and visible controls. It did not inspect private source code, infer a hidden scoring formula from a single result, register accounts, create multiplayer rooms or submit results to other sites. Paths below are relative to each linked site. Repeated records, languages and branches are grouped by page type.

### [7a0.org](https://7a0.org/en)

| Public path | What was checked |
| --- | --- |
| `/`, `/en` | Landing and language entry, settings, Classic and Almanac controls, formation and tactical choices, roll and reroll controls, eligible slots, player movement hints, live scorecard, tournament playback, optional submission, replay and card actions. The rules, strategy, checklist, modes and FAQ are sections of the main page. |
| [Leaderboard](https://7a0.org/leaderboard-embed?locale=en) | Inspected the embedded board in the game. Checked the daily and all-time controls, reset information, ordering rules and switch to the draft scorecard. |
| `/en/r/<card>` | Opened the public link for the completed guest draft. The summary included the result, seed, rating and selected players. No leaderboard post. |
| [Multiplayer](https://7a0.org/en/7a0-multiplayer) | Inspected Cup Final and Full Cup setup. The cup offered 4, 8 or 16 teams, a room password, timed picks and match-by-match or direct results. The join screen asks for a room code. I did not create or join a room. |
| [Copero](https://7a0.org/en/copero-juego) | Checked three pace options. Tried the quick career through creation, academy choice, a transfer decision and a loan offer. Career progression falls outside the IPL team draft. |
| [Privacy](https://7a0.org/en/privacidad), [terms](https://7a0.org/en/terms), [contact](https://7a0.org/en/contact), [disclaimer](https://7a0.org/en/disclaimer) | Reviewed the informational routes. No form submissions or external messages. |

The completed Classic draft reached ten players and rolled a squad with no legal left back. The separate recovery action produced another squad and allowed the eleventh pick. Group results were 5–0, 1–1 and 4–0. The side then went out on penalties. A separate Almanac draw hid player numbers and ratings. In 100xCricket, the existing eligibility checks look ahead through the remaining rolls. Keeping those checks avoids stranding a player at the last pick. Earlier cricket fixtures retain the requested result-only display.

### Other public sites

| Site | Pages and scope |
| --- | --- |
| [7a0.com.br](https://7a0.com.br/en) | A separate game. Reviewed the English landing page and the public responses for `/en/play`, `daily`, `multi`, `livre`, `artilharia`, `perfil`, `copas`, `selecoes`, `como-jogar`, `sobre`, `faq`, `termos` and `privacidade`. Visited the linked play and daily variants for Champions League, Libertadores, Brasileirão, Premier League, La Liga, Bundesliga and Liga Argentina. Public profile and scorers pages have account-dependent content. |
| [BuildXI](https://buildxi.in/) | Inspected home, [draft steps](https://buildxi.in/how-it-works), [ratings](https://buildxi.in/how-ratings-work), [leaderboard](https://buildxi.in/leaderboard), multiplayer, all-time IPL XI, draft simulator and auction simulator explainers, and news index. Observed the shared daily draw and IST reset. |
| [16-0 Game](https://16-0game.com/play) | Inspected home, play setup, daily archive, Hall of Fame, how to play, leaderboard filters, about, privacy, terms and contact. Opened [Guides](https://16-0game.com/guides) and its five articles on a perfect season, rating, XI shape, daily play and simulation. Opened [Analysis](https://16-0game.com/analysis) and its four articles on real squads, leading runs, peak versus season ratings and overseas places. |
| [14-0-0](https://www.14-0-0.com/) | Inspected IPL and Test entries and instructions, daily, guides, ratings, leaderboard entry, teams, greatest IPL and Test teams, all-time IPL XI, best seasons, seasons index, [2008 example](https://www.14-0-0.com/seasons/2008), about, contact, privacy and terms. |

The comparable sites were reviewed by page type. Live room internals, account-only histories, every combination of settings, all historical data pages, every translation, advertising and third-party social links were outside the verified coverage.

## Verification

- TypeScript and production build passed. All 34 unit tests and 46 application tests passed, including historical squad eligibility, Ultra fast playback, invalid submissions, results on both sides, and phone and laptop layouts.
- The packaged release test passed. Two PostgreSQL and Redis scale tests passed, followed by 13 HTTP and load tests. The SQLite and PostgreSQL runs each exercised 128 concurrent Daily sessions against disposable local data.
- In the local production preview, the 2008 XI made 148/7 in 20 overs. The 2026 XI, using Death overs, reached 149/1 in 15.2 overs. All four batting and bowling tables appeared. This was one simulated match.
