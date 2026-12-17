import Link from "next/link";
import {Dices} from "lucide-react";
import {eliteRating, eliteRatingMatches, impactWeight, performanceWeight} from "../../lib/ratings";
import {eliteOpponentStrength, leagueMatches, qualifyingWins, teamScale} from "../../lib/rules";

export const metadata = {title: "How to play"};

export default function HowToPlayPage() {
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>How to play</h1><p>Pick your XI and give it a shot at the IPL trophy.</p></div></header>
    <div className="panel rules-grid">
      <section><h2>Roll and draft</h2><p>Each roll reveals one IPL franchise and season from 2008 to 2026. Pick one player from that roster, then roll again. You get three re-rolls. Choose Eligible only to see who can still fit your XI.</p>
        <p>In <Link href="/play">Solo</Link>, choose Classic for season stats or Blind draft to pick from memory. Ratings appear when you finish. In <Link href="/free">Free Draft</Link>, search by player name across seasons, browse any squad or use Quick fill to complete the open spots.</p>
        <p>You can leave and return to a draft in this tab. Refreshing the page clears unfinished picks.</p></section>
      <section><h2>Set your XI</h2><p>Pick 11 distinct players, including a wicketkeeper and at least five bowling options. Players who delivered at least 12 legal balls in their selected season can count toward the bowling total, including all-rounders and part-time bowlers. Choose up to four overseas players and name a captain.</p>
        <p>Fill the top order (1–3), middle order (4–7) and lower order (8–11). Tap an empty slot on the pitch to filter the current squad by position. Pick a player and tap a highlighted number to place them. Only positions they played for that franchise that season are eligible. Drag or select two slots in the batting order to move or swap players.</p>
        <p>Set the bowling order separately. The first five bowl, with the opening pair taking the new ball and returning late.</p></section>
      <section><h2>Play the tournament</h2><p>Play {leagueMatches} randomly drawn historical IPL opponents. Win at least {qualifyingWins} to reach the semifinal. Both knockout opponents have a historical strength of at least {eliteOpponentStrength}/{teamScale} and play with a tougher match setting.</p>
        <p>Play one match at a time or choose Automatic and Ultra fast. After each match you can see both scorecards until the next game starts. Earlier matches show the result.</p>
        <p>Download a team card at the finish or open Team card and copy an XI link. Friends can try your lineup in Free Draft with a fresh schedule.</p></section>
      <section><h2>Rank your team</h2><p>In <Link href="/daily">Daily Draft</Link>, everyone gets the same draw and league opponents. You get one ranked run per browser each day. Choose a public team name before locking your XI.</p>
        <p>Both <Link href="/rankings">Daily</Link> and <Link href="/rankings?view=all">All-time</Link> count your result immediately. Total wins, including knockouts, come first. Team rating breaks ties, then league net run rate to three decimal places. Identical results share a rank.</p>
        <p>Each board shows the top 100 and your best position. At midnight IST, the daily draw resets and the previous day’s lineups become public. Open a past team to try its XI.</p></section>
      <section className="rules-points"><h2>Player ratings</h2>
        <p>Each role uses {performanceWeight * 100}% season performance and {impactWeight * 100}% season impact.</p>
        <ul><li><strong>Batters</strong> earn their rating through runs and scoring rate relative to the season and innings phase.</li>
          <li><strong>Bowlers</strong> earn their rating through wickets and runs saved relative to the season and innings phase.</li>
          <li><strong>All-rounders</strong> get equal weight for batting and bowling.</li>
          <li><strong>Wicketkeepers</strong> get 75% from batting and 25% from catches and stumpings.</li></ul>
        <p>To earn a rating of {eliteRating} or higher, a player must reach that score and appear in at least {eliteRatingMatches} matches in the same IPL season. Squad members without an appearance are unrated.</p>
        <p>A player’s rating is the same in the draft, archive, and results. The team’s match rating out of {teamScale} combines the XI’s season ratings (75%) with the match result and run-rate margin (25%). The captain’s rating carries 1.5× weight in the XI average.</p>
      </section>
    </div>
    <Link className="primary" href="/play"><Dices size={18} /> Play solo</Link>
  </main>;
}
