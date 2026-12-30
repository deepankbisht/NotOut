import {pageMetadata} from "../../lib/site-metadata";
import Link from "next/link";
import {Dices} from "lucide-react";
import {impactWeight, performanceWeight, ratingThresholds} from "../../lib/season-rating";
import {bowlingPreferenceMargin, closeBowlingWeight, eliteOpponentStrength, leagueMatches, qualifyingWins,
  standardBowlingWeight, teamScale} from "../../lib/rules";

export function generateMetadata() {
  return pageMetadata("/how-to-play", "How to play", "Learn the batting position rules, bowling options, player ratings and how to reach the IPL final.");
}

export default function HowToPlayPage() {
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>How to play</h1><p>Pick your XI and give it a shot at the IPL trophy.</p></div></header>
    <div className="panel rules-grid">
      <section><h2>Roll and draft</h2><p>Each roll reveals one IPL franchise and season from 2008 to 2026. Pick one player from that roster, then roll again. You get up to three re-rolls. Each roll skips squads with no eligible pick for free. If no other squad can complete your XI, Re-roll is disabled. Choose Eligible only to see who fits.</p>
        <p>In <Link href="/play">Solo</Link>, choose Classic for season stats or Blind draft to pick from memory. Ratings appear when you finish. In <Link href="/free">Free Draft</Link>, search by player name across seasons, browse any squad or use Quick fill to complete the open spots.</p>
        <p>In Free Draft, choose an empty slot and select Suggest players to see up to six eligible cricketers across all squads. Search and squad changes keep that slot selected until you fill it or clear the filter.</p>
        <p>Search by franchise, team code or year to narrow your picks. Try “Rohit Mumbai 2020”. You can leave and return to a draft in this tab. Refreshing the page clears unfinished picks.</p></section>
      <section><h2>Set your XI</h2>
        <p>Choose Set formation to pick exact numbers of batters, wicketkeepers, all-rounders and bowlers. The counts must add up to 11. Edit formation keeps your current picks. Choose Use flexible XI to remove role targets.</p>
        <p>Quick fill, search and squad rolls respect your formation. Every player you can select has an open batting slot that leaves a way to finish your XI. The keeper counts as a separate role. You can draft more than one and select who keeps.</p>
        <p>Pick 11 distinct players, including a wicketkeeper and at least five bowling options. Players who delivered at least 12 legal balls in their selected season can count toward the bowling total, including all-rounders and part-time bowlers. Choose up to four overseas players and name a captain.</p>
        <p>Fill the top order (1–3), middle order (4–7) and lower order (8–11). Tap an empty slot on the batting card to filter the current squad by position. Pick a player and tap a highlighted number to place them. Nos. 1–7 must match positions the player actually batted at for that franchise and season. Nos. 8–11 are for bowlers and all-rounders who played that season, even if they never batted. The Can bowl label tells you who counts toward your five options. Drag or select two slots in the batting order to move or swap players.</p>
        <p>In Bowling order, move your five match bowlers to the top. Each row shows the overs they’ll bowl. Balanced splits the opening pair’s overs evenly between the start and finish. Powerplay uses them for overs 1–6 and 19–20. Death overs saves them for 1–2 and 15–20.</p></section>
      <section><h2>Live multiplayer</h2>
        <p>Open <Link href="/multiplayer">Multiplayer</Link> to host a two-team IPL Final or a Full Cup with 4, 8 or 16 entries. Share your code or link. Friends need their own browser session on the same server. A room lasts four hours.</p>
        <p>Choose your formation and bowling plan, then mark ready. The host can start with at least two people. CPU teams fill open cup places. Each turn, roll an IPL squad and place one player. A cricketer can only represent one team across all seasons. The clock is a guide and never picks for you.</p>
        <p>Confirm your batting order, keeper, captain and bowling rotation. Once everyone confirms, the shared knockout bracket and scorecards appear. Multiplayer is unranked. Refresh the room link in the same browser to reconnect.</p>
      </section>
      <section><h2>Challenge a friend</h2>
        <p>Build a team in <Link href="/free?invite=1">Free Draft</Link>, name your captain and choose Challenge a friend. Copy the link and send it yourself. It includes your XI, batting order, captain, keeper and bowling plan. Your name and ranked results stay out of the link.</p>
        <p>Open a challenge to scout the opposing XI. Pick your own team and play one unranked T20. Each side can field the same cricketer. You can also choose Face this XI on any revealed team in <Link href="/rankings">Rankings</Link>. Replay shows the same match. Set up rematch lets you change the team before a fresh simulation.</p>
        <p>To compare two eras, open a year in the <Link href="/squads">IPL archive</Link> and choose Season XI. Face that team and select a different season to play with. Each suggested XI uses Quick fill with that year’s players and the same batting rules.</p>
      </section>
      <section><h2>How each ball is decided</h2>
        <p>Solo and Multiplayer use the same simulation. Each ball draws on the batter’s and bowler’s IPL records for that phase of the innings. When their ratings differ by fewer than {bowlingPreferenceMargin} points, the bowler gets {Math.round(closeBowlingWeight*100)}% of the weight and a small advantage on dots and wickets. At a gap of {bowlingPreferenceMargin} or more, the bowling weight is {Math.round(standardBowlingWeight*100)}%.</p>
        <p>We also check how the pair played against each other in the seasons you picked. Short records carry less weight. Consistent players have smaller swings in form between games.</p>
        <p>The ground, pitch, toss and dew shape each game. Partnerships and recent boundaries help the batting side. A steep chase means more big shots and more risk of getting out. Your captain’s season impact and experience matter most under pressure.</p>
        <p>Open <strong>How matchups shaped the game</strong> on a scorecard to see how often the bowling advantage and past meetings came into play.</p>
      </section>
      <section><h2>Play the tournament</h2><p>Play {leagueMatches} randomly drawn historical IPL opponents. Win at least {qualifyingWins} to reach the semifinal. Both knockout opponents have a historical strength of at least {eliteOpponentStrength}/{teamScale} and play with a tougher match setting.</p>
        <p>A tie goes to a Super Over. The chasing side bats first. In a repeat, the sides switch, dismissed batters stay out and the next opening bowler takes over. After three tied Super Overs, a league game stays tied and the higher seed advances in a knockout.</p>
        <p>Play one match at a time or choose Automatic and Ultra fast. Pause to inspect the last six deliveries and the required run rate. After a match, compare both teams over by over or download the scorecard before you start the next game. Earlier matches show the result.</p>
        <p>If you leave a match, return to its draft room in the same tab and choose Resume tournament or Resume match. Refreshing clears playback progress. You can still open a locked Daily result from Daily Draft.</p>
        <p>Open Tournament stats at the finish to see how your XI batted, bowled and fielded across all matches. Super Overs are separate from these totals and league net run rate.</p>
        <p>Download a team card at the finish or open Team card and copy an XI link. Friends can try your lineup in Free Draft with a fresh schedule.</p></section>
      <section><h2>Rank your team</h2><p>In <Link href="/daily">Daily Draft</Link>, everyone gets the same squad order and league opponents. Which squads you skip depends on your XI. You get one ranked run per browser each day. Choose a public team name before locking your XI.</p>
        <p>Both <Link href="/rankings">Daily</Link> and <Link href="/rankings?view=all">All-time</Link> count your result immediately. Total wins, including knockouts, come first. Team rating breaks ties, then league net run rate to three decimal places. Identical results share a rank.</p>
        <p>Each board shows the top 100 and your best position. At midnight IST, the daily draw resets and the previous day’s lineups become public. Open a past team to try its XI.</p></section>
      <section className="rules-points"><h2>Player ratings</h2>
        <p>Each role uses {performanceWeight * 100}% season performance and {impactWeight * 100}% season impact.</p>
        <ul><li><strong>Batters</strong> earn points for total runs, runs per match, scoring rate and protecting their wicket.</li>
          <li><strong>Bowlers</strong> earn points for total wickets, wickets per match and runs saved.</li>
          <li><strong>All-rounders</strong> keep the score from their stronger skill and earn extra credit for contributions with the other.</li>
          <li><strong>Wicketkeepers</strong> build on their batting score with catches and stumpings.</li></ul>
        <p>We compare scoring rates and dismissals with the same phase of that IPL season. Impact gives extra weight to the powerplay and death overs.</p>
        <p>Higher ratings require a minimum number of matches in the same IPL season.</p>
        <dl className="rating-thresholds" aria-label="Minimum matches for each rating">
          {ratingThresholds.map(({rating, matches}) => <div key={rating}>
            <dt>{rating}+</dt><dd>{matches} matches</dd>
          </div>)}
        </dl>
        <p>For example, if the formula gives a player 96 after six matches, their rating is capped at 89. More appearances raise the ceiling without adding bonus points. Players with no appearances stay unrated.</p>
        <p>A player’s rating is the same in the draft, archive, and results. The team’s match rating out of {teamScale} combines the XI’s season ratings (75%) with the match result and run-rate margin (25%). The captain’s rating carries 1.5× weight in the XI average.</p>
      </section>
    </div>
    <Link className="primary" href="/play"><Dices size={18} /> Play solo</Link>
  </main>;
}
