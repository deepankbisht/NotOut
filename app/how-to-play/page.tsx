import Link from "next/link";
import {Dices} from "lucide-react";
import {leagueMatches, playerScale, qualifyingWins, teamScale} from "../../lib/rules";

export default function HowToPlayPage() {
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>How to play</h1><p>Pick your XI and give it a shot at the IPL trophy.</p></div></header>
    <div className="panel rules-grid">
      <section><h2>Roll and draft</h2><p>Each roll reveals one IPL franchise from a specific season. Pick one player from that roster, then roll again. You get three re-rolls. In Free Draft, browse any available roster.</p></section>
      <section><h2>Set your XI</h2><p>Spend up to 100 credits on 11 distinct players. Include a wicketkeeper and five bowling options, with at most four overseas players. Set your batting order and choose a captain.</p></section>
      <section><h2>Play the tournament</h2><p>Play {leagueMatches} league matches against seven opponents. Win at least {qualifyingWins} to enter the semifinal alongside the three highest-ranked opponents. Win the semifinal to reach the final.</p></section>
      <section><h2>Rank your team</h2><p>League standings sort by wins and net run rate. The Daily and All-Time leaderboards sort by total wins, including knockouts, then team rating. Daily entries close at midnight IST.</p></section>
      <section className="rules-points"><h2>Player ratings out of {playerScale}</h2>
        <ul><li><strong>Performance (50%)</strong> measures batting, bowling, and fielding execution for the player’s opportunities and conditions.</li>
          <li><strong>Impact (35%)</strong> measures runs added or saved and the value of wickets and fielding. Taking a set batter’s wicket is worth more than dismissing the tail.</li>
          <li><strong>Importance (15%)</strong> reflects workload and contributions under pressure, including close chases.</li></ul>
        <p>Draft cards use historical season data. The team’s match rating out of {teamScale} combines player contributions (75%) with the result and run-rate margin (25%). The captain’s rating carries 1.5× weight within the player contribution. Runs and wickets decide matches.</p>
      </section>
    </div>
    <Link className="primary" href="/play"><Dices size={18} /> Play solo</Link>
  </main>;
}
