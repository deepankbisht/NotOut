import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {buildSync} from "esbuild";
import source from "../data/ipl.json";
import type {DraftRecord, Role} from "../lib/draft";
import {seasonRating} from "../lib/season-rating";

const baselines: Record<string, number[][]> = source.baselines;
const roster = source.squads.map(({players, ...squad}) => ({
  ...squad,
  players: players.map((p): DraftRecord => {
    if (p.id !== squad.id + "-" + p.person) throw new Error("Unexpected player identifier " + p.id);
    const rating = p.matches ? seasonRating({...p, role: p.role as Role}, baselines[squad.year]) : undefined;
    const powerplay = p.bowling[0].reduce((sum, count) => sum + count, 0);
    return [p.person, p.name, p.role, p.overseas, p.matches, p.runs, p.balls, p.wickets, p.conceded,
      p.delivered, p.catches, p.stumpings, p.battingPositions, powerplay,
      rating?.performance ?? 0, rating?.impact ?? 0, rating?.overall ?? 0];
  }),
}));

const path = "data/draft-pool.json";
const output = JSON.stringify(roster);
if (!existsSync(path) || readFileSync(path, "utf8") !== output) writeFileSync(path, output);
buildSync({entryPoints: ["lib/simulation-worker.ts"], bundle: true, platform: "node",
  target: "node24", format: "cjs", outfile: "generated/simulation.cjs"});
buildSync({entryPoints: ["scripts/api-server.ts"], bundle: true, platform: "node",
  target: "node24", format: "cjs", external: ["pg", "piscina", "@redis/client"], outfile: "generated/api.cjs"});
