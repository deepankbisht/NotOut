import {bowlingPlans, scheduledOvers} from "./bowling-plan";
import {brandName} from "./brand";
import {formatOvers, runRate} from "./match-playback";
import type {Innings, Match, Performance, RunResult, SuperOver} from "./simulation";
import {hasBatted, hasBowled} from "./tournament-stats";

export function matchMargin(match: Match, winner?: string) {
  if (match.result === "Tied") return "Match tied";
  const outcome = winner ? winner + " won" : match.result;
  if (match.margin === "Super Over") return `${outcome} in the Super Over`;
  if (match.margin === "Higher league seed") return `${outcome} on league seeding`;
  if (match.margin === "Higher bracket seed") return `${outcome} on bracket seeding`;
  return `${outcome} by ${match.margin}`;
}

export function conditionsText(match: Match, team: string) {
  const c=match.conditions;
  if (!c) return;
  const winner=c.toss==="ours" ? team : match.opponent;
  return {venue:c.venue, pitch:c.pitch+" pitch", dew:"Simulated dew · "+c.dew,
    toss:winner+" won the toss and chose to "+c.decision+"."};
}

export function factorsText(score: Innings) {
  const factors=score.factors;
  if (!factors) return;
  const {closeBalls,historyBalls,example}=factors;
  const counts = `Bowlers had the close-rating edge on ${closeBalls} of ${score.balls} balls. Head-to-head records informed ${historyBalls}.`;
  if (!example) return counts;
  return counts + ` Largest historical sample · ${example.batter} vs ${example.bowler} — ${example.runs} runs off ${example.balls} balls, ${example.wickets} ${example.wickets===1?"dismissal":"dismissals"}.`;
}

// Build a plain text file from the current fixture only. Do not include the
// draft seed, share code or other match results.
export function matchReport(result: RunResult, match: Match, winner?: string) {
  const label = match.stage === "League stage" ? `League match ${result.matches.indexOf(match) + 1}` : match.stage;
  const outcome = winner ? matchMargin(match,winner) : `${result.name} · ${matchMargin(match)}`;
  const lines = [`${brandName} · ${label}`, `${result.name} vs ${match.opponent}`, outcome];
  const conditions=conditionsText(match,result.name);
  if(conditions) lines.push(conditions.venue,conditions.pitch,conditions.dew,conditions.toss);
  function pair(round: SuperOver, tieBreak: boolean) {
    const order = round.battingFirst === "theirs" ? ["theirs", "ours"] as const : ["ours", "theirs"] as const;
    for (const side of order) {
      const ours = side === "ours";
      const innings = round[side];
      const batters = ours ? round.stats : round.opponentStats;
      const bowlers = ours ? round.opponentStats : round.stats;
      const name = (p: Performance, drafted: boolean) => p.name +
        (p.id === (drafted ? result.lineup.captain : result.rival?.captain) ? " (C)" : "") +
        (p.id === (drafted ? result.lineup.keeper : match.opponentKeeper) ? " (WK)" : "");
      lines.push("", `${ours ? result.name : match.opponent} · Batting`,
        `${innings.runs}/${innings.wickets} in ${formatOvers(innings.balls)} overs`);
      const factors=factorsText(innings);
      if(factors) lines.push(factors);
      if (innings.deliveries) {
        const wides = innings.deliveries.filter(ball => ball === "wide").length;
        lines.push(`Extras · ${wides} ${wides === 1 ? "wide" : "wides"}`);
      }
      if (!batters) lines.push("Batting figures unavailable");
      for (const p of batters ?? []) {
        if (!hasBatted(p)) {
          if (!tieBreak) lines.push(name(p, ours) + " · Did not bat");
          continue;
        }
        const sr = p.faced ? (100 * p.runs / p.faced).toFixed(2) : "—";
        lines.push(`${name(p, ours)} · ${p.out ? p.dismissal ?? "Out" : "Not out"} · ${p.runs} (${p.faced}) · 4s ${p.fours ?? "—"} · 6s ${p.sixes ?? "—"} · SR ${sr}`);
      }
      lines.push("", `${ours ? match.opponent : result.name} · Bowling`, "Overs–Maidens–Runs–Wickets");
      if (!bowlers) lines.push("Bowling figures unavailable");
      for (const p of (bowlers ?? []).filter(hasBowled).sort((a, b) => (a.firstBowlingOver ?? 20) - (b.firstBowlingOver ?? 20))) {
        lines.push(`${name(p, !ours)} · ${formatOvers(p.balls)}–${p.maidens ?? "—"}–${p.conceded}–${p.wickets} · Wd ${p.wides ?? "—"} · Econ ${runRate(p.conceded, p.balls)}`);
      }
    }
  }
  pair(match, false);
  match.superOvers?.forEach((round, i) => {
    lines.push("", `Super Over ${i + 1}`);
    pair(round, true);
  });
  for (const side of [result.lineup, result.rival]) {
    if (!side?.bowlingOrder?.length) continue;
    const plan = side.bowlingPlan ?? "balanced";
    const players = side === result.lineup ? match.stats : match.opponentStats;
    lines.push("", "Bowling plan · " + side.name + " · " + bowlingPlans[plan].label);
    side.bowlingOrder.slice(0, 5).forEach((id, i) => {
      const player = players?.find((p) => p.id === id);
      if (player) lines.push(player.name + " · Scheduled overs " + scheduledOvers(plan, i).join(", "));
    });
  }
  return lines.join("\n") + "\n";
}
