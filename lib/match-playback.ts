import type {Delivery, Innings, Match, SuperOver} from "./simulation";

type Side = "ours" | "theirs";
type Score = {runs: number; wickets: number | null; balls: number};
type Step = {score: Score; event: string; recent?: Delivery[]; partnership?: number; pace: "start" | "ball" | "highlight" | "over"};
type Frame = Step & {
  batting: Side;
  bowler?: string;
  scores: Record<Side, Score | undefined>;
  phase: string;
  target?: number;
  ballsLeft: number;
  complete: boolean;
};

const openingScore = {runs: 0, wickets: 0, balls: 0};

const events: Partial<Record<Delivery, string>> = {
  0: "Dot ball", 1: "1 run", 4: "4 runs", 6: "Six", wide: "Wide · 1 extra", wicket: "Wicket",
};

export const formatOvers = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

export const runRate = (runs: number, balls: number) => balls > 0 ? (runs * 6 / balls).toFixed(2) : "—";

export function nextOverStep(frames: Frame[], step: number) {
  const current = frames[step];
  if (current.complete) return step + 1;
  const overEnd = Math.floor(current.score.balls / 6) * 6 + 6;
  for (let next = step + 1; next < frames.length; next++) {
    const frame = frames[next];
    if (frame.complete || frame.score.balls >= overEnd) return next;
  }
  return step + 1;
}

function scoreSteps(innings: Innings, start: string): Step[] {
  const steps: Step[] = [{score: openingScore, event: start, pace: "start", partnership:0}];
  const highlights = new Map<string, string[]>();
  for (const {ball, text} of innings.highlights ?? []) {
    const messages = highlights.get(ball);
    if (messages) messages.push(text);
    else highlights.set(ball, [text]);
  }

  let runs = 0;
  let wickets = 0;
  let balls = 0;
  let partnership = 0;
  if (innings.deliveries?.length) {
    for (const [index, delivery] of innings.deliveries.entries()) {
      const wide = delivery === "wide";
      balls += Number(!wide);
      wickets += Number(delivery === "wicket");
      runs += wide ? 1 : delivery === "wicket" ? 0 : delivery;
      partnership = delivery === "wicket" ? 0 : partnership + (delivery === "wide" ? 1 : delivery);
      const ball = `${Math.floor((balls - 1) / 6)}.${(balls - 1) % 6 + 1}`;
      const messages = wide ? undefined : highlights.get(ball);
      steps.push({
        score: {runs, wickets, balls},
        partnership,
        recent: innings.deliveries.slice(Math.max(0, index - 5), index + 1),
        event: messages?.join(" · ") || events[delivery] || `${delivery} runs`,
        pace: messages || delivery === 4 ? "highlight" : "ball",
      });
    }
  } else {
    // Saved tournaments from before delivery playback contain over totals and optional highlights.
    innings.overs?.forEach((overRuns, index) => {
      const last = index === innings.overs.length - 1;
      const events = innings.highlights?.filter(({ball}) => ball.startsWith(`${index}.`));
      runs += overRuns;
      wickets += events?.filter(({kind}) => kind === "wicket").length ?? 0;
      steps.push({
        score: {
          runs,
          wickets: last ? innings.wickets : innings.highlights ? wickets : null,
          balls: last ? innings.balls : (index + 1) * 6,
        },
        event: events?.at(-1)?.text ?? `${overRuns} ${overRuns === 1 ? "run" : "runs"} from the over`,
        pace: "over",
      });
    });
    if (steps.length === 1 && (innings.runs || innings.wickets || innings.balls)) {
      const {runs, wickets, balls} = innings;
      steps.push({score: {runs, wickets, balls}, event: "Innings complete", pace: "over"});
    }
  }
  return steps;
}

// Use the recorded over totals, including any wides in an unfinished over.
// Older saves may only know the wicket count at the end of an innings.
export function overScores(innings: Innings): Score[] {
  let runs = 0;
  let wickets = 0;
  let ball = 0;
  const fall = new Map<number, number>();
  for (const delivery of innings.deliveries ?? []) {
    const over = Math.floor(ball / 6);
    if (delivery === "wicket") fall.set(over, (fall.get(over) ?? 0) + 1);
    if (delivery !== "wide") ball++;
  }
  return innings.overs.map((total, index) => {
    const last = index === innings.overs.length - 1;
    runs += total;
    wickets += fall.get(index) ?? 0;
    return {runs, balls: last ? innings.balls : (index + 1) * 6,
      wickets: last ? innings.wickets : innings.deliveries?.length ? wickets : null};
  });
}

export function matchPlayback(match: Match): Frame[] {
  const frames: Frame[] = [];

  function addInningsPair(innings: SuperOver, first: Side, superOver?: number) {
    const second = first === "ours" ? "theirs" : "ours";
    const {runs, wickets, balls} = innings[first];
    const firstScore = {runs, wickets, balls};
    const limit = superOver === undefined ? 120 : 6;

    for (const [index, batting] of ([first, second] as const).entries()) {
      const chasing = index === 1;
      const phase = superOver === undefined ? (chasing ? "Chase" : "First innings") : `Super Over ${superOver}`;
      const steps = scoreSteps(innings[batting], chasing ? "The chase begins" : superOver ? "Super Over begins" : "Play begins");
      steps.forEach(({score, ...step}, stepIndex) => {
        const scores = {ours: undefined, theirs: undefined, [batting]: score};
        const ballsBefore = steps[stepIndex - 1]?.score.balls ?? 0;
        const bowlerIndex = innings[batting].overBowlers?.[Math.floor(ballsBefore / 6)];
        const fielders = batting === "ours" ? innings.opponentStats : innings.stats;
        frames.push({
          ...step, score, phase, batting,
          bowler: bowlerIndex === undefined ? undefined : fielders?.[bowlerIndex]?.name,
          scores: chasing ? {...scores, [first]: firstScore} : scores,
          target: chasing ? runs + 1 : undefined,
          ballsLeft: Math.max(0, limit - score.balls),
          complete: stepIndex === steps.length - 1,
        });
      });
    }
  }

  addInningsPair(match, match.battingFirst ?? "ours");
  match.superOvers?.forEach((round, index) => addInningsPair(round, round.battingFirst ?? "ours", index + 1));
  return frames;
}
