import {ReportForm} from "./report-form";
import {dayInIndia} from "../../lib/draft";
import Link from "next/link";
import {ArrowLeft} from "lucide-react";
import {brandName} from "../../lib/brand";
import {pageMetadata} from "../../lib/site-metadata";
import {supportLink} from "../../lib/support";

export function generateMetadata() {
  return pageMetadata("/about", "About and privacy", `See how ${brandName} handles your team, Daily rankings, browser cookie and IPL data.`);
}

export default function About() {
  const support = supportLink(process.env.CRICKET_SUPPORT);
  return <main className="shell content-page">
    <Link className="quiet" href="/"><ArrowLeft size={15} /> Home</Link>
    <header className="section-heading">
      <div><h1>About and privacy</h1><p>{brandName} is an independent fan game. It has no affiliation with the IPL or its teams.</p></div>
    </header>
    <div className="panel rules-grid">
      <section><h2>What other players see</h2>
        <p>Daily results appear as Anonymous on the <Link href="/rankings">rankings</Link>. If your result reaches the top 100 on either board, you can choose a public team name after the tournament or stay anonymous.</p>
        <p>Keep personal details out of your name. Your lineup becomes visible after the draw closes at midnight in India.</p>
        <p>The game keeps ranked entries and scorecards for the all-time table. The daily reset changes the draw and leaves past entries intact.</p>
      </section>
      <section><h2>Your browser</h2>
        <p>A first-party cookie identifies this browser to the game for up to one year. The server stores a hashed identifier with your ranked entry.</p>
        <p>Clearing cookies removes your access to saved results from that browser. It does not delete existing rankings.</p>
        <p>If you switch between light and dark mode, a separate cookie remembers that choice for up to one year.</p>
        <p>Unfinished drafts and playback progress live in the current tab. Refreshing clears them. You can reopen a submitted result from
          {" "}<Link href="/daily">Daily Draft</Link> until the draw closes.</p>
      </section>
      <section><h2>Unranked play</h2>
        <p>In <Link href="/multiplayer">Multiplayer</Link>, other room members see your player number, picks and results. The server associates your seat with your browser cookie. Rooms expire after four hours. This tab remembers your last room code so you can rejoin.</p>
        <p>Share the room link only with friends. If you set a room password, send it separately and use a new one just for this game.</p>
        <p>The server simulates Solo, Free and head-to-head games without saving them on the rankings.</p>
        <p>Anyone with an XI or challenge link can read and reuse the selected players, captain, keeper and bowling plan.
          The link leaves out your team name and browser cookie. Shared links can appear in browser history and server request logs.</p>
      </section>
      <section><h2>Scores and ratings</h2>
        <p>The <Link href="/squads">IPL archive</Link> shows recorded matches. The games you play use simulated opponents and scores.</p>
        <p>{brandName} calculates its own ratings from each player’s season. Read
          {" "}<Link href="/how-to-play">How to play</Link> for the scoring rules and role weights.</p>
      </section>
      <section id="support" className="rules-points"><h2>Reports and removal requests</h2>
        <p>For removals, use the browser you played in so we can match your entry. Never send your cookie, password or session details.</p>
        <p>The operator sees the request, team name, board, date and whether your browser matches.
          We keep the report and any matching browser identifier until the operator closes it. Encrypted backups may retain earlier copies.</p>
        <ReportForm today={dayInIndia()} />
        {support && <p><a href={support} rel="noreferrer">Contact the game operator</a></p>}
      </section>
      <section className="rules-points"><h2>Data credits</h2>
        <p>This game contains information from <a href="https://cricsheet.org/downloads/">Cricsheet</a> and the
          {" "}<a href="https://cricsheet.org/register/">Cricsheet Register</a>, available under the
          {" "}<a href="https://opendatacommons.org/licenses/by/1-0/">ODC Attribution License</a>.
          We use match records to compile scorecards, batting positions and season statistics.</p>
        <p>Additional squad and player details come from <a href="https://www.iplt20.com/">IPL player lists</a>,
          {" "}<a href="https://crex.com/series/indian-premier-league-2008-8B/team-squad">CREX</a> and
          {" "}<a href="https://github.com/omjanamanchi/ipl-analytics/blob/main/data/player_meta_ipl.csv">IPL Analytics</a>.</p>
      </section>
    </div>
  </main>;
}
