import {ArrowDown, Crown, Trophy} from "lucide-react";
import {leagueMatches, qualifyingWins} from "../lib/rules";

/** A scroll-led explanation, deliberately separate from interactive drafting. */
export function DraftJourney() {
  return <section className="draft-journey" aria-labelledby="journey-title">
    <div className="journey-stage">
      <header className="journey-header"><h2 id="journey-title">From the draw.<br />To the final.</h2><span>THE MAKING OF YOUR XI</span></header>
      <div className="journey-window"><div className="journey-track">
        <article className="journey-panel"><div className="journey-copy"><span className="journey-step">01 / DRAFT</span>
          <h3>Different eras.<br />Same team.</h3><p>Pick eleven players from IPL history. Put the names you believe in on one team sheet.</p></div>
          <figure className="journey-photo"><img src="/images/cricket-hero.webp" alt="A batter sends the ball into the night" width="1536" height="1024" loading="lazy" /><figcaption>YOUR SELECTION. THEIR SEASON.</figcaption></figure>
        </article>
        <article className="journey-panel"><div className="journey-copy"><span className="journey-step">02 / CAPTAIN</span>
          <h3>One name.<br />Extra weight.</h3><p>Set the batting order and name a captain. Their season rating carries 1.5× weight in your XI rating.</p></div>
          <div className="journey-captain" aria-hidden="true"><Crown size={42} strokeWidth={1} /><span>C</span><div className="journey-lineup">{Array.from({length:11}, (_,i)=><b key={i} data-captain={i===2}>{String(i+1).padStart(2,"0")}</b>)}</div><small>ELEVEN PLAYERS / ONE CAPTAIN</small></div>
        </article>
        <article className="journey-panel"><div className="journey-copy"><span className="journey-step">03 / COMPETE</span>
          <h3>Earn your<br />last over.</h3><p>Face {leagueMatches} historical opponents. Win {qualifyingWins} league matches to reach the semifinal, then play for the trophy.</p></div>
          <div className="journey-trophy" aria-hidden="true"><Trophy size={150} strokeWidth={.7} /><div><strong>{leagueMatches}</strong><span>MATCHES</span><i /><strong>{qualifyingWins}</strong><span>WINS TO QUALIFY</span></div></div>
        </article>
      </div></div>
      <div className="journey-footer" aria-hidden="true"><span>KEEP SCROLLING <ArrowDown size={12} /></span><div className="journey-meter"><i /></div><span>DRAFT / CAPTAIN / COMPETE</span></div>
    </div>
  </section>;
}
