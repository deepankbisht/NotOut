import Link from "next/link";
import {Dices} from "lucide-react";

export default function HowToPlayPage() {
  return <main className="shell content-page">
    <header className="section-heading"><div><h1>How to play</h1><p>Pick your XI and give it a shot at the IPL trophy.</p></div></header>
    <div className="panel rules-grid">
      <section><h2>Roll and draft</h2><p>Each roll reveals one IPL franchise from a specific season. Pick one player from that roster, then roll again. You get three re-rolls. In Free Draft, browse any available roster.</p></section>
      <section><h2>Set your XI</h2><p>Spend up to 100 credits on 11 distinct players. Include a wicketkeeper and five bowling options, with at most four overseas players. Set your batting order and choose a captain.</p></section>
      <section><h2>Play the tournament</h2><p>Play five league games. The top four enter the IPL playoffs. Choose match-by-match reveal or automatic playback, then look through wickets, boundaries, and scorecards.</p></section>
      <section><h2>Rank your team</h2><p>The Daily Draft gives everyone the same draw sequence. Submit one ranked XI before midnight IST. The leaderboard sorts by tournament finish, then average match points.</p></section>
      <section className="rules-points"><h2>Match points</h2>
        <ul><li>1 per batting run. Highest milestone bonus applies: 4 at 30, 8 at 50, or 16 at 100.</li>
          <li>25 per bowler wicket and 1 per dot ball. After two overs, economy of 6 or lower earns 6, while 10 or higher costs 4.</li>
          <li>8 per catch or direct-hit run-out and 12 per stumping.</li>
          <li>Your captain earns 1.5× their match points. Runs and wickets still decide the match.</li></ul>
      </section>
    </div>
    <Link className="primary" href="/play"><Dices size={18} /> Play solo</Link>
  </main>;
}
