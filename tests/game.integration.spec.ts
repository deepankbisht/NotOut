import {expect, test, type APIRequestContext} from "@playwright/test";
import type {RoomView} from "../lib/multiplayer";
import type {RunResult} from "../lib/simulation";
import {playersById, roleCounts} from "../lib/draft";
import {lineupCode} from "../lib/lineup-link";
import {dailyLineup, practiceLineup, rolledLineup} from "./lineups";

const game = "/api/game";

async function practiceDraft(request: APIRequestContext, name?: string) {
  const draw = await request.get(game + "?draw=practice");
  expect(draw.ok()).toBe(true);
  expect(draw.headers()["cache-control"]).toContain("no-store");
  return rolledLineup((await draw.json()).seed, name);
}

test("report intake rejects invalid submissions and never serves the private inbox", async ({request, baseURL}) => {
  const route = "/api/report";
  const headers = {Origin: baseURL!};
  const data = {kind: "name", team: "Private XI", board: "all", day: "2026-01-01"};
  expect((await request.get(route)).status()).toBe(405);
  expect((await request.post(route, {data, headers: {Origin: "https://other.example"}})).status()).toBe(403);
  expect((await request.post(route, {data, headers: {...headers, "sec-fetch-site": "cross-site"}})).status()).toBe(403);
  expect((await request.post(route, {data: "{}", headers})).status()).toBe(415);
  expect((await request.post(route, {data: {...data, team: "x".repeat(9000)}, headers})).status()).toBe(413);
  for (const invalid of [{kind: "delete"}, {team: " "}, {team: "a\u0000b"},
    {team: "x".repeat(33)}, {day: "2025-02-29"}, {day: "2999-01-01"}, {board: "unknown"}, {owner: "forged"}]) {
    expect((await request.post(route, {data: {...data, ...invalid}, headers})).status()).toBe(400);
  }
  const sent = await Promise.all([1,2].map(() => request.post(route, {data, headers})));
  for (const reply of sent) {
    expect(reply.status()).toBe(202);
    expect(reply.headers()["cache-control"]).toContain("no-store");
    expect(await reply.json()).toEqual({accepted: true});
  }
});

test("daily entries require a server-issued, unmodified cookie", async ({request}) => {
  const initial = await request.get(game);
  const {challenge: {day}} = await initial.json();
  const cookie = initial.headers()["set-cookie"].split(";")[0];
  const data = {mode: "daily", day, lineup: dailyLineup(day, "Session check")};
  const modified = cookie.slice(0, -1) + (cookie.endsWith("a") ? "b" : "a");
  for (const invalid of ["cricket_browser=00000000-0000-4000-8000-000000000001", modified, cookie.split(".")[0]]) {
    const response = await request.post(game, {data, headers: {cookie: invalid}});
    expect(response.status()).toBe(409);
    expect((await response.json()).sessionRequired).toBe(true);
  }
  expect((await (await request.get(game, {headers: {cookie}})).json()).result).toBeNull();
});

test("only same-origin browser requests can submit a tournament", async ({request, baseURL}) => {
  const data = {mode: "practice", lineup: await practiceDraft(request)};
  for (const headers of [{origin: "https://example.invalid"}, {origin: "null"},
    {"sec-fetch-site": "cross-site"}, {"sec-fetch-site": "same-site"}] as Record<string, string>[]) {
    const response = await request.post(game, {data, headers});
    expect(response.status()).toBe(403);
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["cache-control"]).toBe("no-store");
  }
  expect((await request.post(game, {data, headers: {origin: baseURL!, "sec-fetch-site": "same-origin"}})).status()).toBe(200);
});

test("every page load uses a fresh script nonce and denies embedding", async ({request}) => {
  const nonces = new Set<string>();
  for (const path of ["/", "/", "/daily", "/squads", "/seasons/2024", "/rankings"]) {
    const response = await request.get(path);
    const policy = response.headers()["content-security-policy"];
    const scripts = policy.split(";").find((rule) => rule.trim().startsWith("script-src ")) ?? "";
    const nonce = scripts.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    expect(scripts).not.toMatch(/unsafe-inline|unsafe-eval/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
    const tags = (await response.text()).match(/<script\b[^>]*>/gi) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
    nonces.add(nonce!);
  }
  expect(nonces.size).toBe(6);
});

test("readiness checks persistent storage without creating a player session", async ({request}) => {
  const check = await request.get("/api/health");
  expect(check.status()).toBe(200);
  expect(check.headers()["set-cookie"]).toBeUndefined();
  expect(check.headers()["cache-control"]).toBe("no-store");
  expect(await check.json()).toEqual({status: "ready"});
});

test("public previews leave browser sessions alone and unknown views are rejected", async ({request}) => {
  const preview = await request.get(game + "?rankings=all&preview=1");
  expect(preview.ok()).toBe(true);
  expect(preview.headers()["set-cookie"]).toBeUndefined();
  expect(preview.headers()["cache-control"]).toBe("no-store");
  const invalid = await request.get(game + "?rankings=other");
  expect(invalid.status()).toBe(400);
});

test("team names are decided only after a qualifying Daily result, once and by its owner", async ({request,playwright,baseURL}) => {
  const {challenge:{day}} = await (await request.get(game)).json();
  const nameUrl = game + "?name=1";
  const submit = (name:unknown, date=day) => request.post(nameUrl, {data:{name,day:date}});
  expect((await submit("Early")).status()).toBe(409);
  const draft = {mode:"daily",day,lineup:dailyLineup(day, "Should stay private")};
  const saved = await request.post(game,{data:draft});
  expect((await saved.json()).result.name).toBe("Anonymous");
  const positions = await (await request.get(game+"?rankings=mine")).json();
  expect(positions.daily.rank).toBeLessThanOrEqual(100);
  expect(positions.namePending).toBe(true);
  expect((await submit("Previous", "2025-01-01")).status()).toBe(409);
  for (const invalid of [null, 3, "a".repeat(33), "only\u0000", "\u200b", "\u202eunsafe"]) {
    expect((await submit(invalid)).status()).toBe(400);
  }
  const other = await playwright.request.newContext({baseURL});
  try {
    await other.get(game);
    expect((await other.post(nameUrl,{data:{name:"Stolen",day}})).status()).toBe(409);
  } finally {await other.dispose();}
  const names = ["Deccan Club", "दिल्ली XI"];
  const replies = await Promise.all(names.map(name=>submit(name)));
  expect(replies.map(r=>r.status()).sort()).toEqual([200,409]);
  const winner = names[replies.findIndex(r=>r.ok())];
  expect((await submit(winner)).status()).toBe(200);
  expect((await submit("Replace")).status()).toBe(409);
  expect((await (await request.get(game+"?rankings=mine")).json()).namePending).toBe(false);
  for (const res of [await request.get(game), await request.post(game,{data:draft})]) {
    const {result} = await res.json();
    expect(result.name).toBe(winner);
    expect(result.lineup.name).toBe(winner);
    expect(result.standings.find((r:{yours:boolean})=>r.yours).team).toBe(winner);
  }
  for (const view of ["daily","all"]) {
    const {rankings} = await (await request.get(game+"?rankings="+view)).json();
    expect(rankings.find((r:{mine:boolean})=>r.mine).name).toBe(winner);
  }
});

test("a ranked entry requires a browser session and is visible on both boards immediately", async ({request}) => {
  const day = (await (await request.get(game)).json()).challenge.day;
  const data = {mode: "daily", day, lineup: dailyLineup(day, "Both boards XI")};
  const noSession = await request.post(game, {data, headers: {cookie: "cricket_browser=invalid"}});
  expect(noSession.status()).toBe(409);
  const saved = await request.post(game, {data});
  expect(saved.ok()).toBe(true);
  expect(saved.headers()["x-content-type-options"]).toBe("nosniff");
  const positions = await (await request.get(`${game}?rankings=mine`)).json();
  for (const view of ["daily", "all"]) {
    const board = await (await request.get(`${game}?rankings=${view}`)).json();
    const row = board.rankings.find((item: {mine: boolean}) => item.mine);
    expect(positions[view]).toEqual({rank: row.rank, total: board.total});
    expect(row).toMatchObject({name: "Anonymous", nrr: expect.any(Number)});
    expect(row).not.toHaveProperty("lineup");
    expect(row).not.toHaveProperty("browser");
  }
});

test("an imported or hand-picked XI cannot play as the user's side in any tournament", async ({request}) => {
  const lineup = practiceLineup();
  const {challenge: {day}} = await (await request.get(game)).json();
  for (const mode of ["practice", "solo", "daily"]) {
    const reply = await request.post(game, {data: {mode, day, lineup, squad: "mi-2020", year: 2020}});
    expect(reply.status(), mode).toBe(400);
  }
});

test("a tournament draw is random and bound to its browser, mode and rolled players", async ({request, playwright, baseURL}) => {
  const outsider = await playwright.request.newContext({baseURL});
  try {
    for (const query of ["draw=daily", "draw=practice&year=2018", "draw=solo&team=RR", "draw=practice&seed=mine"]) {
      expect((await request.get(game + "?" + query)).status()).toBe(400);
    }
    for (const mode of ["practice", "solo"] as const) {
      const draw = () => request.get(game + "?draw=" + mode).then(res => res.json());
      const {seed} = await draw();
      expect((await draw()).seed).not.toEqual(seed);
      const lineup = rolledLineup(seed, "My XI", mode);
      const data = {mode, lineup};
      expect((await outsider.post(game, {data})).status()).toBe(400);
      const other = mode === "solo" ? "practice" : "solo";
      for (const invalid of [
        {...data, lineup: rolledLineup("chosen", "My XI", mode)},
        {mode: other, lineup: rolledLineup(seed, "My XI", other)},
        {...data, lineup: {...practiceLineup(), draft: lineup.draft}},
      ]) expect((await request.post(game, {data: invalid})).status()).toBe(400);
      expect((await request.post(game, {data})).status()).toBe(200);
    }
  } finally { await outsider.dispose(); }
});

test("a practice submission returns scorecards for both XIs without saving a ranked result", async ({request}) => {
  const lineup = await practiceDraft(request);
  const response = await request.post(game, {data: {mode: "practice", lineup}});
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const {result}: {result: RunResult} = await response.json();
  expect(result.matches.length).toBeGreaterThanOrEqual(14);
  expect(result.lineup).toEqual({...lineup, name:"Your XI"});
  for (const match of result.matches) {
    expect(match.stats.map(({id}) => id)).toEqual(lineup.ids);
    expect(match.opponentStats).toHaveLength(11);
    expect(match.opponentStats?.some(({id}) => id === match.opponentKeeper)).toBe(true);
  }
  const daily = await request.get(game);
  expect((await daily.json()).result).toBeNull();
});

test("the API rejects malformed, oversized, and ineligible submissions", async ({request}) => {
  const nonJson = await request.post(game, {headers: {"Content-Type": "text/plain"},
    data: JSON.stringify({mode: "practice", lineup: practiceLineup()})});
  expect(nonJson.status()).toBe(415);
  const invalidJson = await request.post(game, {headers: {"Content-Type": "application/json"}, data: "{"});
  expect(invalidJson.status()).toBe(400);
  const oversized = await request.post(game, {data: {mode: "practice", note: "a".repeat(8_192)}});
  expect(oversized.status()).toBe(413);
  const lineup = practiceLineup();
  lineup.ids[1] = lineup.ids[0];
  const duplicate = await request.post(game, {data: {mode: "practice", lineup}});
  expect(duplicate.status()).toBe(400);
  expect((await duplicate.json()).error).toContain("appear only once");
});

test("an invalid anonymous session ID is replaced with a generated token", async ({request}) => {
  const response = await request.get(game, {headers: {cookie: `cricket_browser=${"-".repeat(36)}`}});
  expect(response.ok()).toBe(true);
  expect(response.headers()["set-cookie"]).toMatch(/cricket_browser=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/);
  expect((await response.json()).result).toBeNull();
});

test("submissions store only the fields the game uses", async ({request}) => {
  const lineup = await practiceDraft(request, "  Scope check  ");
  const response = await request.post(game, {data: {mode: "practice", lineup: {...lineup, note: "Local test label"}}});
  expect(response.ok()).toBe(true);
  const {result}: {result: RunResult} = await response.json();
  expect(result.lineup).toEqual({...lineup, name: "Your XI"});
});

test("overlapping daily submits produce one saved run and keep session results separate", async ({request, playwright, baseURL}) => {
  const initial = await request.get(game);
  const {challenge} = await initial.json();
  expect(initial.headers()["set-cookie"]).toMatch(/cricket_browser=.*HttpOnly.*SameSite=Lax/i);
  const day: string = challenge.day;
  const lineup = dailyLineup(day, "Check A");
  const stale = await request.post(game, {data: {mode: "daily", day: "2000-01-01", lineup}});
  expect(stale.status()).toBe(409);

  const submissions = await Promise.all(["Check A", "Check B", "Check C"].map((name) =>
    request.post(game, {data: {mode: "daily", day, lineup: {...lineup, name}}})));
  const results = await Promise.all(submissions.map(async (response) => {
    expect(response.ok()).toBe(true);
    return (await response.json()).result as RunResult;
  }));
  for (const result of results) expect(result).toEqual(results[0]);
  expect((await (await request.get(game)).json()).result).toEqual(results[0]);

  const other = await playwright.request.newContext({baseURL});
  try {
    expect((await (await other.get(game)).json()).result).toBeNull();
    const own = (await (await request.get(`${game}?rankings=daily`)).json()).rankings;
    expect(own.filter(({mine}: {mine: boolean}) => mine)).toHaveLength(1);
    const publicRows = (await (await other.get(`${game}?rankings=daily`)).json()).rankings;
    expect(publicRows.find(({name}: {name: string}) => name === results[0].name)).toMatchObject({mine: false});
    expect(publicRows.every((row: object) => !("lineup" in row))).toBe(true);
  } finally {
    await other.dispose();
  }
});

test("friendlies require the browser’s own completed draft and never consume a Daily entry", async ({request,playwright,baseURL}) => {
  const {challenge: {day}} = await (await request.get(game)).json();
  const lineup = practiceLineup();
  const challenge = lineupCode({...lineup, bowlingPlan: "death"});
  const manual = {mode: "practice", lineup, challenge};
  expect((await request.post(game, {data: manual})).status()).toBe(400);
  const start = await request.post("/api/rooms",{data:{action:"beginChallenge"}});
  expect(start.status()).toBe(201);
  let room:RoomView = (await start.json()).room;
  const data = {...manual,draftCode:room.code};
  expect((await request.post(game,{data})).status()).toBe(409);
  const send = (action:string,fields={}) => request.post("/api/rooms",
    {data:{code:room.code,revision:room.revision,action,...fields}});
  const update = async (action:string,fields={})=>{
    const res=await send(action,fields);
    expect(res.status()).toBe(200);
    room=(await res.json()).room;
  };
  const seen=new Set<string>([room.squad!]);
  for(let i=0;i<3;i++){
    await update("reroll",{change:room.changes!.year && i===1 ? "year" : "team"});
    seen.add(room.squad!);
    expect(room.seats[0].rerolls).toBe(2-i);
  }
  expect(seen.size).toBe(4);
  expect((await send("reroll",{change:"team"})).status()).toBe(400);
  expect((await send("reroll",{change:"year"})).status()).toBe(400);
  for(let i=0;i<11;i++){
    if(i) await update("roll");
    expect(room.seats[0].rerolls).toBe(0);
    const [[id,[position]]]=Object.entries(room.options!);
    expect(playersById.get(id)?.squad).toBe(room.squad);
    await update("pick",{id,position});
  }
  expect(room.phase).toBe("confirm");
  for (const invalid of [{...data, challenge: "broken"}, {...data, challenge: null}, {...data, challenge: [challenge]},
    {...data, challenge: challenge.replace(lineup.ids[0], lineup.ids[1])},
    {...data, mode: "daily", day, lineup: dailyLineup(day, "Invalid")},
    {...data, lineup: {...lineup, bowlingPlan: "constructor"}}]) {
    expect((await request.post(game, {data: invalid})).status()).toBe(400);
  }
  expect((await request.post(game,{data})).status()).toBe(409);
  const picked=room.seats[0].lineup;
  const submission={...data,lineup:{...picked,captain:picked.ids[0]}};
  const outsider=await playwright.request.newContext({baseURL});
  try {
    expect((await outsider.post(game,{data:submission})).status()).toBe(409);
  } finally { await outsider.dispose(); }
  const response = await request.post(game, {data:submission});
  expect(response.ok()).toBe(true);
  const {result} = await response.json();
  expect(result.matches).toHaveLength(1);
  expect(result.rival.bowlingPlan).toBe("death");
  expect((await (await request.get(game)).json()).result).toBeNull();
});

test("a rolled XI can swap openers without changing its draft history", async ({request}) => {
  const lineup = await practiceDraft(request);
  [lineup.ids[0], lineup.ids[1]] = [lineup.ids[1], lineup.ids[0]];
  const response = await request.post(game, {data: {mode: "practice", lineup}});
  expect(response.status()).toBe(200);
  expect((await response.json()).result.lineup.ids).toEqual(lineup.ids);
});

test("the game validates exact formation counts on rolled Free teams", async ({request}) => {
  const lineup = await practiceDraft(request);
  const target = roleCounts(lineup.ids.map(id => playersById.get(id)!));
  for (const formation of [null, {...target, WK: 0}, {...target, AR: target.AR + 1, BOWL: target.BOWL - 1}]) {
    const response = await request.post(game, {data: {mode: "practice", lineup: {...lineup, formation}}});
    expect(response.status()).toBe(400);
  }
  const valid = await request.post(game, {data: {mode: "practice", lineup: {...lineup, formation: target}}});
  expect(valid.ok()).toBe(true);
  expect((await valid.json()).result.lineup.formation).toEqual(target);
});

test("the server rejects unrolled teams, illegal lower-order players and a missing fifth bowling option", async ({request}) => {
  const lineup = practiceLineup();
  delete lineup.bowlingOrder;
  lineup.ids[7] = "mi-2020-81049310"; // Jayant Yadav played without batting.
  lineup.ids[8] = "mi-2020-dbe50b21"; // Hardik Pandya did not bowl in 2020.
  const post = () => request.post(game, {data: {mode: "practice", lineup}});
  // A legal but hand-picked XI can't be submitted, even in practice.
  expect((await post()).status()).toBe(400);
  lineup.ids[7] = "dc-2026-84d9c311"; // A specialist batter who actually played at No. 8.
  const batter = await post();
  expect(batter.status()).toBe(400);
  expect((await batter.json()).error).toContain("bowler or all-rounder");
  lineup.ids[7] = "mi-2020-81049310";
  lineup.ids[10] = "rcb-2016-c3a96caf";
  const four = await post();
  expect(four.status()).toBe(400);
  expect((await four.json()).error).toContain("five bowling options");
});
