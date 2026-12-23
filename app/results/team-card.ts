import {bowlingPlans} from "../../lib/bowling-plan";
import {brandName, brandSlug} from "../../lib/brand";
import {clubColors, playersById} from "../../lib/draft";
import type {RunResult} from "../../lib/simulation";

export async function downloadTeamCard(run: RunResult) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  await document.fonts.ready;

  const sage = "#b8d8b7";
  const white = "#ffffff";
  const muted = "#c8d6ce";
  const body = '700 32px "DM Sans Variable", sans-serif';
  const label = '700 24px "DM Sans Variable", sans-serif';
  const display = '800 54px "Barlow Condensed", sans-serif';
  function text(value: string, x: number, y: number, font: string, color: string, width: number, right = false) {
    context!.font = font;
    context!.fillStyle = color;
    context!.textAlign = right ? "right" : "left";
    context!.fillText(value, x, y, width);
  }

  context.fillStyle = "#151919";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = sage;
  context.fillRect(0, 0, canvas.width, 12);
  context.save();
  context.translate(80, 78);
  context.rotate(Math.PI / 5);
  context.fillStyle = "#b8d8b7";
  context.beginPath();
  context.arc(0, 0, 28, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#151919";
  context.lineWidth = 2;
  context.setLineDash([4, 3]);
  context.beginPath();
  context.ellipse(0, 0, 5, 26, 0, 0, Math.PI * 2);
  context.stroke();
  context.restore();
  text(brandName, 125, 96, "bold 53px Georgia, serif", white, 350);
  text("IPL   /   PLAYING XI", 1020, 86, label, sage, 420, true);
  text(run.name, 56, 194, '800 82px "Barlow Condensed", sans-serif', white, 960);
  const nrr = run.standings.find((row) => row.yours)?.nrr;
  const {ours, theirs, result} = run.matches[0];
  const metrics = run.rival ? [
    ["T20 FRIENDLY", result], ["YOUR XI", ours.runs + "/" + ours.wickets],
    ["RIVAL", theirs.runs + "/" + theirs.wickets], ["RATING", run.teamRating?.toFixed(1) ?? "—"],
  ] : [
    ["FINISH", run.stage],
    ["WINS", run.wins + " / " + run.matches.length],
    ["RATING", run.teamRating?.toFixed(1) ?? "—"],
    ["LEAGUE NRR", nrr?.toFixed(3) ?? "—"],
  ];
  metrics.forEach(([title, value], i) => {
    const x = [60, 435, 640, 835][i];
    text(title, x, 259, label, muted, 190);
    text(value, x, 318, display, sage, i === 0 ? 344 : 185);
  });

  text("NO.", 60, 389, label, muted, 70);
  text("PLAYER", 145, 389, label, muted, 450);
  text("SEASON", 633, 389, label, muted, 185);
  text("ROLE", 833, 389, label, muted, 94);
  text("RTG", 1018, 389, label, muted, 82, true);
  run.lineup.ids.forEach((id, i) => {
    const player = playersById.get(id);
    const entry = run.playerRatings?.find((rated) => rated.id === id);
    const name = player?.name ?? entry?.name ?? run.matches[0]?.stats.find((s) => s.id === id)?.name ?? "—";
    const captain = id === run.lineup.captain;
    const y = 410 + i * 78;
    context.fillStyle = i % 2 ? "#1d2322" : "#26332e";
    context.fillRect(44, y, 992, 76);
    text(String(i + 1).padStart(2, "0"), 60, y + 49, label, muted, 57);
    text(name + (captain ? " (C)" : "") + (id === run.lineup.keeper ? " (WK)" : ""),
      145, y + 49, body, captain ? sage : white, 456);
    text(player ? player.club + " " + player.year : "—", 633, y + 49, label, player ? clubColors[player.club] : muted, 177);
    text(player?.role ?? "—", 833, y + 49, label, muted, 92);
    text(String(entry?.rating?.overall ?? "—"), 1018, y + 49, body, white, 80, true);
  });
  text("C   Captain      /      WK   Wicketkeeper", 60, 1320, label, muted, 660);
  text(bowlingPlans[run.lineup.bowlingPlan ?? "balanced"].label + "  /  IPL", 1018, 1320, label, sage, 315, true);

  const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!file) throw new Error("PNG unavailable");
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${brandSlug}-xi.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
