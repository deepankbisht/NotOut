import {test, expect, type APIRequestContext} from "@playwright/test";
import type {RoomView} from "../lib/multiplayer";
import {playersById,squadsById} from "../lib/draft";
import {verifyInnings} from "./verify-innings";

const url = "/api/rooms";
const host = {action:"create",size:4,blind:false,seconds:30,name:"Goa",password:"private-innings"};
test("a delayed ready request cannot undo a captain's later setup edit", async ({request}) => {
  const {room:{code}} = await (await request.post(url,{data:host})).json();
  const ready = {action:"ready", code, revision:1, plan:"balanced"};
  expect((await request.post(url,{data:ready})).status()).toBe(200);
  const edited = await request.post(url,{data:{action:"unready", code, revision:2}});
  expect(edited.status()).toBe(200);
  const stale = await request.post(url,{data:ready});
  expect(stale.status()).toBe(409);
  expect((await stale.json()).room.seats[0].ready).toBe(false);
  expect((await request.post(url,{data:{...ready,revision:4}})).status()).toBe(409);
  expect((await request.post(url,{data:{...ready,revision:3,plan:"death"}})).status()).toBe(200);
});

test("sixteen simultaneous entrants draft unique XIs and finish the same 15-match cup", async ({request,playwright,baseURL})=>{
  test.setTimeout(120000);
  const guests = await Promise.all(Array.from({length:15},()=>playwright.request.newContext({baseURL})));
  try {
    const created = await request.post(url,{data:{...host,size:16,password:""}});
    const {room:{code}} = await created.json();
    const joins = await Promise.all(guests.map((api,i)=>api.post(url,{data:{action:"join",code,name:"Squad "+i}})));
    expect(joins.map(r=>r.status())).toEqual(Array(15).fill(200));
    const ready = await Promise.all([request,...guests].map(api=>api.post(url,{data:{action:"ready",code,revision:16,plan:"balanced"}})));
    expect(ready.map(r=>r.status())).toEqual(Array(16).fill(200));
    const start = await request.post(url,{data:{action:"start",code,revision:32}});
    let room: RoomView = (await start.json()).room;
    expect(room.seats).toHaveLength(16);
    expect(room.phase).toBe("draft");
    expect(room.seats.every((s:RoomView["seats"][number])=>s.ready && !s.cpu)).toBe(true);
    // Join order can differ from the order the requests were sent.
    const owners = [request];
    for (const [index, join] of joins.entries()) owners[(await join.json()).room.me] = guests[index];
    expect(room.seats.map(s=>s.lineup.name)).toEqual(Array.from({length:16},(_,i)=>"Player "+(i+1)));
    const update = async (api:APIRequestContext, action:string, fields={}) => {
      const res = await api.post(url,{data:{action,code,revision:room.revision,...fields}});
      expect(res.status()).toBe(200);
      room = (await res.json()).room;
      await res.dispose();
    };
    const people = new Set<string>();
    for(let i=0;i<176;i++) {
      expect(room.turn).toBe(i%16);
      const owner = owners[room.turn];
      await update(owner,"roll");
      const [[id,[position]]] = Object.entries(room.options!);
      expect(people.has(playersById.get(id)!.person)).toBe(false);
      people.add(playersById.get(id)!.person);
      await update(owner,"pick",{id,position});
    }
    expect(room.phase).toBe("confirm");
    const locks = await Promise.all(owners.map((api,i)=>{
      const {ids,keeper} = room.seats[i].lineup;
      return api.post(url,{data:{action:"confirm",code,revision:room.revision,ids,keeper,captain:ids[0]}});
    }));
    expect(locks.map(r=>r.status())).toEqual(Array(16).fill(200));
    const results = await Promise.all(owners.map(async api=>{
      const response=await api.get(url+"?code="+code);
      const {room}:{room:RoomView}=await response.json();
      await response.dispose();
      expect(room.phase).toBe("finished");
      expect(room.fixtures).toHaveLength(15);
      return room.fixtures.map(f=>f.winner);
    }));
    expect(new Set(results.map(r=>r.join(","))).size).toBe(1);
    const finished:RoomView=(await (await request.get(url+"?code="+code)).json()).room;
    for (const f of finished.fixtures) {
      const m=f.result.matches[0];
      verifyInnings(m.ours,m.stats,m.opponentStats!);
      verifyInnings(m.theirs,m.opponentStats!,m.stats);
    }
  } finally {
    await Promise.all(guests.map(api=>api.dispose()));
  }
});

test("a private room protects its state, accepts one competing pick and shares one cup", async ({request,playwright,baseURL})=>{
  const guest = await playwright.request.newContext({baseURL});
  const outsider = await playwright.request.newContext({baseURL});
  try {
    expect((await request.post(url,{data:host, headers:{origin:"https://example.com"}})).status()).toBe(403);
    expect((await request.post(url,{data:{...host,size:7}})).status()).toBe(400);
    expect((await request.post(url,{data:{...host,name:" ".repeat(9000)}})).status()).toBe(413);
    const created = await request.post(url,{data:host});
    expect(created.status()).toBe(201);
    expect(created.headers()["cache-control"]).toContain("no-store");
    expect(await created.text()).not.toMatch(/private-innings|passwordHash|members|reserves|"seed"/);
    let room: RoomView = (await created.json()).room;
    const code = room.code;
    const read = url+"?code="+code;
    const action = (api:APIRequestContext, action:string, fields={}) =>
      api.post(url,{data:{action,code,revision:room.revision,...fields}});
    const update = async (api:APIRequestContext, kind:string, fields={})=>{
      const res = await action(api,kind,fields);
      expect(res.status(),(await res.text()).slice(0,130)).toBe(200);
      room = (await res.json()).room;
    };
    expect((await guest.get(read)).status()).toBe(403);
    expect((await action(guest,"join",{name:"Mumbai",password:"fake"})).status()).toBe(403);
    await update(guest,"join",{name:"Mumbai",password:host.password});
    expect(room.me).toBe(1);
    expect((await action(guest,"start")).status()).toBe(403);
    const ready = await Promise.all([request,guest].map(api=>action(api,"ready",{plan:"balanced"})));
    expect(ready.map(r=>r.status())).toEqual([200,200]);
    room = (await (await request.get(read)).json()).room;
    await update(request,"start");
    expect(room.seats.filter(s=>s.cpu)).toHaveLength(2);
    expect((await action(guest,"roll")).status()).toBe(403);
    expect((await action(outsider,"roll")).status()).toBe(403);
    expect((await outsider.get(read)).status()).toBe(403);
    const taken = new Set<string>();
    for(let i=0;i<22;i++) {
      const api = i%2 ? guest : request;
      await update(api,"roll");
      if(i===0) {
        const first=squadsById.get(room.squad!)!;
        expect((await action(api,"roll")).status()).toBe(400);
        expect((await action(api,"reroll",{change:"team",team:"MI"})).status()).toBe(400);
        expect((await action(api,"reroll",{change:"both"})).status()).toBe(400);
        const pair=await Promise.all([1,2].map(()=>action(api,"reroll",{change:"team"})));
        expect(pair.map(r=>r.status()).sort()).toEqual([200,409]);
        room=(await (await api.get(read)).json()).room;
        expect(room.seats[0].rerolls).toBe(2);
        expect(squadsById.get(room.squad!)!.year).toBe(first.year);
        expect(squadsById.get(room.squad!)!.short).not.toBe(first.short);
      }
      if (i === 1) {
        const prior = room.lastPick!;
        const duplicate = await action(guest, "pick", {id: prior.id, position: prior.position});
        expect(duplicate.status()).toBe(409);
        expect((await duplicate.json()).error).toContain("Player 1 already picked " + playersById.get(prior.id)!.name);
        const current: RoomView = (await (await guest.get(read)).json()).room;
        expect(current.revision).toBe(room.revision);
        expect(current.turn).toBe(1);
        expect(current.seats).toEqual(room.seats);
        expect(current.options).toEqual(room.options);
      }
      const options = Object.entries(room.options!);
      for (const [id] of options) expect(taken.has(playersById.get(id)!.person)).toBe(false);
      const [[id,[position]]] = options;
      taken.add(playersById.get(id)!.person);
      if (!i) {
        expect((await action(api,"pick",{id:"__proto__",position})).status()).toBe(400);
        const pair = await Promise.all([1,2].map(()=>action(api,"pick",{id,position})));
        expect(pair.map(p=>p.status()).sort()).toEqual([200,409]);
        room = (await (await api.get(read)).json()).room;
      } else await update(api,"pick",{id,position});
    }
    expect(room.phase).toBe("confirm");
    const confirm = (i:number) => {
      const {ids,keeper} = room.seats[i].lineup;
      return {ids,keeper,captain:ids[0]};
    };
    expect((await action(request,"confirm",confirm(1))).status()).toBe(400);
    const locked = await Promise.all([request,guest].map((api,i)=>action(api,"confirm",confirm(i))));
    expect(locked.map(r=>r.status())).toEqual([200,200]);
    const [a,b] = await Promise.all([request,guest].map(async api=>(await (await api.get(read)).json()).room as RoomView));
    expect(a.fixtures).toEqual(b.fixtures);
    expect(a.fixtures).toHaveLength(3);
    expect(a.fixtures.at(-1)?.result.matches[0].opponentStats).toHaveLength(11);
    expect((await (await request.get(read+"&since="+a.revision)).json()).unchanged).toBe(true);
    expect((await (await request.get("/api/game")).json()).result).toBeNull();
  } finally {await guest.dispose();await outsider.dispose();}
});
