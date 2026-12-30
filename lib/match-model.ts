import {bowlingPreferenceMargin, closeBowlingWeight, standardBowlingWeight} from "./rules";

export type Conditions = {
  venue: string;
  pitch: "Batting-friendly" | "Balanced" | "Bowling-friendly";
  dew: "None" | "Light" | "Heavy";
  toss: "ours" | "theirs";
  decision: "bat" | "field";
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max,n));

// Blend both players' phase profiles. Add more league-average deliveries
// for short seasons and phases with little evidence.
export function samplePrior(matches: number, balls: number) {
  return 30 + Math.max(0,7-matches)*5 + Math.max(0,24-balls)*.5;
}

export function bowlerWeight(batter?: number, bowler?: number) {
  return batter !== undefined && bowler !== undefined && Math.abs(batter-bowler) < bowlingPreferenceMargin
    ? closeBowlingWeight : standardBowlingWeight;
}

// This is a game mechanic, not a historical captaincy statistic.
export function captainInfluence(impact: number, matches: number) {
  return clamp((impact-60)/40,-1,1)*Math.min(matches/12,1)*.024;
}

export function chasePressure(needed: number, balls: number, wickets: number) {
  if (!Number.isFinite(needed) || needed <= 0 || !balls) return 0;
  const required = 6*needed/balls;
  return clamp((required-7.5)/9 + Math.max(0,wickets-4)*.05,0,1) * (1-.6*Math.min(1,balls/120));
}

export function momentumAfter(previous: number, outcome: number) {
  if (outcome===7) return -.5;
  return clamp(previous*.77 + (outcome>=4 ? .36 : outcome===0 ? -.13 : .02),-1,1);
}

export function battingEdge(stand: number, momentum: number) {
  return .017*Math.min(stand/50,1) + .022*momentum;
}

// The neutral prior is 36 balls. A short head-to-head cannot dominate
// the two season profiles. Missing records contribute exactly zero.
export function matchupEdge({balls,runs,wickets}: {balls:number; runs:number; wickets:number}) {
  return clamp(.16*(runs - 1.35*balls - 6*(wickets-.05*balls))/(balls+36),-.055,.055);
}

const outcomeTilt = [-1, .15, .65, .8, 1.15, 1.35, 1.6, -2.3];
const riskTilt = [.02,-.21,-.1,0,.16,.2,.32,.48];

// Build this once per pair and phase. A near tie also gives a small
// defensive edge, including if both historical distributions are identical.
export function deliveryWeights(bat: number[], bowl: number[], batter: number | undefined,
  bowler: number | undefined, history: number) {
  const share = bowlerWeight(batter,bowler);
  const edge = history - (share>.5 ? .035 : 0);
  return bat.map((rate,i)=>(rate*(1-share)+bowl[i]*share)*(1+edge*outcomeTilt[i]));
}

// High required rates trade singles for boundary attempts and dismissal risk.
// Renormalise after all adjustments, with positive multipliers at both extremes.
export function drawDelivery(weights: number[], edge: number, risk: number, draw: number) {
  const advantage = clamp(edge,-.22,.22);
  let total = 0;
  for (let i=0;i<8;i++) total += weights[i]*(1+advantage*outcomeTilt[i]+risk*riskTilt[i]);
  let chance = draw*total;
  for (let i=0;i<7;i++) {
    chance -= weights[i]*(1+advantage*outcomeTilt[i]+risk*riskTilt[i]);
    if (chance<0) return i;
  }
  return 7;
}
