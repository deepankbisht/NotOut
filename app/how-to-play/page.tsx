import Link from "next/link";
import {Dices} from "lucide-react";
import {eliteRating, eliteRatingMatches, impactWeight, performanceWeight} from "../../lib/ratings";
import {eliteOpponentStrength, leagueMatches, qualifyingWins, teamScale} from "../../lib/rules";

export default function HowToPlayPage() {
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>How to play</h1><p>Pick your XI and give it a shot at the IPL trophy.</p></div></header>
    <div className="panel rules-grid">
      <section><h2>Roll and draft</h2><p>Each roll reveals one IPL franchise and season from 2008 to 2026. Pick one player from that roster, then roll again. You get three re-rolls. In Free Draft, browse any squad directly.</p></section>
      <section><h2>Set your XI</h2><p>Pick 11 distinct players, including a wicketkeeper and at least five bowling options. Players who delivered at least 12 legal balls in their selected season can count toward the bowling total, including all-rounders and part-time bowlers. Choose up to four overseas players and name a captain.</p>
        <p>Fill the top order (1–3), middle order (4–7) and lower order (8–11). Pick a player and tap a highlighted number on the pitch to place them. Only positions they played for that franchise that season are eligible. Drag or select two slots in the batting order to move or swap players.</p>
        <p>Set the bowling order separately. The first five bowl, with the opening pair taking the new ball and returning late.</p></section>
      <section><h2>Play the tournament</h2><p>Play {leagueMatches} randomly drawn historical IPL opponents. Win at least {qualifyingWins} to reach the semifinal. Both knockout opponents have a historical strength of at least {eliteOpponentStrength}/{teamScale} and play with a tougher match setting.</p>
        <p>Follow the score ball by ball. Play one match at a time or switch to Automatic to keep the tournament moving.</p></section>
      <section><h2>Rank your team</h2><p>League standings sort by wins and net run rate. The Daily Draft gives everyone the same opponents for that day. Daily and All-Time rankings sort by total wins, including knockouts, then team rating.</p>
        <p>The Daily board shows the top 100 teams and your own rank. At midnight IST, the draw resets and completed teams become eligible for the All-Time board.</p></section>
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
