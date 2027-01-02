import {test, expect, devices, type Page} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {readFile} from "node:fs/promises";
import {playersById, validateLineup} from "../lib/draft";
import type {RoomView} from "../lib/multiplayer";
import {verifyInnings} from "./verify-innings";

const button = (p:Page, name:string) => p.getByRole("button", {name, exact:true});
const team = ["Player 1","Player 2","Player 3","Player 4"];

async function fits(p: Page) {
  expect.soft(await p.evaluate(()=>document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

async function accessible(page: Page, phase: string) {
  const audit = await new AxeBuilder({page}).include(".mp")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
  expect.soft(audit.violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary]),phase).toEqual([]);
}

test("four independent captains draft, reorder, play and review the entire cup", async ({browser,playwright,baseURL},info)=>{
  test.setTimeout(210000);
  const firefox = await playwright.firefox.launch();
  const webkit = await playwright.webkit.launch();
  const sessions = await Promise.all([
    webkit.newContext({...devices["iPhone 13"],baseURL,viewport:{width:375,height:812}}),
    firefox.newContext({baseURL,viewport:{width:1366,height:768}}),
    browser.newContext({...devices["Pixel 7"],baseURL,viewport:{width:320,height:710}}),
    browser.newContext({baseURL,viewport:{width:1440,height:900}}),
  ]);
  const clients = await Promise.all(sessions.map(context=>context.newPage()));
  const [host,guest,phone,desktop] = clients;
  const errors:string[] = [];
  const shot = (p:Page,name:string)=>p.screenshot({path:info.outputPath(name+".png"),animations:"disabled",scale:"css"});
  try {
    for (const p of clients) {
      p.on("pageerror",e=>errors.push(e.message));
      p.setDefaultTimeout(9000);
    }
    await Promise.all(clients.map(p=>p.goto("/multiplayer")));
    for(const p of [guest,phone]) await button(p,"Switch to Light mode").click();
    await host.getByRole("button",{name:/Full Cup/}).click();
    await button(host,"16").click();
    await button(host,"4").click();
    await button(host,"20s").click();
    await expect(host.getByLabel("Team name")).toHaveCount(0);
    await button(host,"Create multiplayer room").click();
    await expect(button(host,"Start draft")).toBeDisabled();
    const invite = host.getByLabel("Invite link");
    await expect(invite).toHaveValue(/room=[A-Z2-9]{7}$/);
    const link = await invite.inputValue();
    const code = new URL(link).searchParams.get("room")!;
    const view = async(p: Page):Promise<RoomView> => (await (await p.request.get("/api/rooms?code="+code)).json()).room;
    for (const [i,p] of clients.entries()) {
      if (i) {
        if (i===2) {
          await button(p,"Join with code").click();
          await p.getByLabel("Room code").fill(code.toLowerCase());
        } else await p.goto(link);
        await expect(p.getByLabel("Team name")).toHaveCount(0);
        await button(p,"Join room").click();
        await expect(p.getByRole("heading",{name:"Room lobby"})).toBeVisible();
        await expect(button(p,"Start draft")).toHaveCount(0);
      }
      if(i!==3) {
        await button(p,"Set formation").click();
        const dialog=p.getByRole("dialog");
        await dialog.getByRole("button",{name:["Balanced","All-round","Bat deep"][i],exact:true}).click();
        if (i===0) {
          await button(p,"Decrease batters").click();
          await expect(button(p,"Apply formation")).toBeDisabled();
          await button(p,"Increase wicketkeepers").click();
        }
        await button(p,"Apply formation").click();
      }
      await button(p,["Powerplay","Balanced","Death overs","Balanced"][i]).click();
      await fits(p);
    }
    await shot(phone,"lobby");
    await accessible(phone,"Lobby");
    await Promise.all(clients.map(p=>button(p,"Mark ready").click()));
    await expect(button(host,"Start draft")).toBeEnabled();
    await button(guest,"Edit setup").click();
    await expect(button(host,"Start draft")).toBeDisabled();
    await button(guest,"Mark ready").click();
    await button(host,"Start draft").click();
    await expect(host.getByText("Your turn")).toBeVisible();
    for(let n=0;n<44;n++){
      const p=clients[n%4];
      await button(p,"Roll squad").click();
      const picks=p.getByRole("button",{name:/^Pick .* at No\. /});
      await expect(picks.first()).toBeVisible();
      if(n===0) {
        const squads = new Set<string>();
        for(let remaining=3;remaining>=0;remaining--){
          await expect(p.locator(".squad-changes")).toContainText(remaining+" change");
          squads.add((await view(p)).squad!);
          if(remaining) {
            const year=button(p,"Change year");
            await (remaining===2 && await year.isEnabled() ? year : button(p,"Change team")).click();
          } else await expect(button(p,"Change team")).toBeDisabled();
        }
        expect(squads.size).toBe(4);
        await expect(guest.locator(".mp-roster")).toBeVisible();
        await expect(guest.locator(".mp-positions")).toHaveCount(0);
        await p.reload();
        await expect(button(p,"Change team")).toBeDisabled();
        await expect(button(p,"Change year")).toBeDisabled();
        await expect(button(guest,"Change year")).toHaveCount(0);
      }
      if(n<4){
        await fits(p);
        if(n===2) await accessible(p,"Draft");
        const filter=p.getByRole("group",{name:"Filter by role"});
        const role=filter.locator("button:enabled").nth(1);
        await role.click();
        const label=await role.innerText();
        expect((await p.locator(".mp-roster li span").allTextContents()).every(t=>t.startsWith(label))).toBe(true);
        await button(p,"All").click();
        const unavailable = p.locator(".mp-locked summary");
        if(await unavailable.count()) { await unavailable.click(); await unavailable.click(); }
        if(n%2===0) {
          await p.getByRole("link",{name:"View my XI"}).tap();
          await expect(button(p,"Back to draft")).toBeInViewport();
          await button(p,"Back to draft").tap();
          await expect(p.locator(".mp-franchise")).toBeInViewport({ratio:0.98});
          const turn = (await p.locator(".mp-turn").boundingBox())!;
          const squad = (await p.locator(".mp-franchise").boundingBox())!;
          expect(squad.y).toBeGreaterThanOrEqual(turn.y + turn.height);
        }
        await shot(p,"draft-"+n);
      }
      if(n%2===0) await picks.first().tap();
      else await picks.first().click();
      if(n%4===3) console.log("Completed draft round", (n+1)/4);
    }
    await Promise.all(clients.map(async(p,i)=>{
      await expect(button(p,"Confirm XI")).toBeDisabled();
      const bat=p.locator(".order-player");
      const before=await bat.nth(7).locator("strong").innerText();
      await bat.nth(7).click();
      await bat.nth(8).click();
      await expect(bat.nth(8)).toContainText(before);
      await button(p,"Bowling order").click();
      const first=await bat.first().locator("strong").innerText();
      if(i===3) await bat.first().dragTo(bat.nth(1));
      else {
        await bat.first().click();
        await bat.nth(1).click();
      }
      await expect(bat.nth(1).locator("strong")).toHaveText(first);
      await button(p,"Batting order").click();
      await p.getByRole("combobox",{name:"Captain",exact:true}).selectOption({index:1});
      if(!i) await p.getByRole("combobox",{name:"Wicketkeeper",exact:true}).selectOption({index:1});
      await fits(p);
      if(i===3) await accessible(p,"Confirm XI");
      await shot(p,"order-"+i);
    }));
    await Promise.all(clients.map(p=>button(p,"Confirm XI").click()));
    await Promise.all(clients.map(p=>expect(p.locator(".mp-winner h2")).toBeVisible({timeout:15000})));
    const room=await view(host);
    expect(room.phase).toBe("finished");
    expect(room.seats.some(s=>s.cpu)).toBe(false);
    expect(new Set(room.seats.flatMap(s=>s.lineup.ids.map(id=>playersById.get(id)!.person))).size).toBe(44);
    for(const s of room.seats) expect(validateLineup(s.lineup,"practice","")).toBeNull();
    expect(room.fixtures.map(f=>f.round)).toEqual(["Semifinal","Semifinal","Final"]);
    const final=room.fixtures[2];
    expect([final.home,final.away]).toEqual(room.fixtures.slice(0,2).map(f=>f.winner));
    for (const f of room.fixtures) {
      const m=f.result.matches[0];
      verifyInnings(m.ours,m.stats,m.opponentStats!);
      verifyInnings(m.theirs,m.opponentStats!,m.stats);
      console.log(f.round, team[f.home],m.ours.runs+"/"+m.ours.wickets,team[f.away],m.theirs.runs+"/"+m.theirs.wickets,"Winner",team[f.winner],m.margin);
    }
    await Promise.all(clients.map(async(p,i)=>{
      const state=await view(p);
      expect(state.me).toBe(i);
      expect(state.fixtures).toEqual(room.fixtures);
      await expect(p.locator(".mp-winner h2")).toHaveText(team[final.winner]);
      await shot(p,"cup-"+i);
      expect.soft(await p.locator(".mp-bracket").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      for(const [idx,f] of room.fixtures.entries()){
        await p.locator(".mp-bracket button").nth(idx).click();
        await expect(p.locator(".mp-match h2")).toHaveText(f.round);
        await expect(p.locator(".match-conditions")).toContainText(f.result.matches[0].conditions!.venue);
        await expect(p.locator(".score-strip > div > span")).toHaveText([team[f.home],team[f.away]]);
        await expect(p.locator(".match-scorecard-body > .match-innings-tables .match-batting-table tbody tr")).toHaveCount(22);
        await expect(p.locator(".score-strip .versus")).toContainText(team[f.winner]);
      }
      await p.locator(".scorecard-details > summary").click();
      await p.locator(".match-factors > summary").click();
      await expect(p.locator(".match-factors li")).toHaveCount(2);
      await expect(p.locator(".scorecard-details tbody tr")).toHaveCount(22);
      await expect(p.locator(".scorecard-details .rating-cell")).toHaveCount(22);
      await p.locator(".run-comparison summary").click();
      await p.getByRole("slider").press("Home");
      await expect(p.getByRole("slider")).toHaveValue("1");
      for (const summary of await p.locator(".innings-highlights summary").all()) await summary.click();
      if(i===3) {
        const first = p.locator(".innings-highlights details").first();
        await first.locator("summary").press("Tab");
        await expect(first.locator("ul")).toBeFocused();
      }
      await fits(p);
      if(i===2 || i===3) await accessible(p,"Scorecard");
      await p.locator(".mp-match").evaluate(el=>el.scrollIntoView({block:"start",behavior:"instant"}));
      await shot(p,"final-"+i);
      await button(p,"Replay match").click();
      await button(p,"Pause").click();
      await expect(p.locator(".live-match")).toHaveAttribute("data-paused","true");
      await expect(p.locator(".live-match .match-conditions")).toContainText(final.result.matches[0].conditions!.venue);
      await expect(p.locator(".live-context")).toContainText("Partnership");
      if(i===2) await accessible(p,"Replay");
      await button(p,"Ultra fast").click();
      await button(p,"Normal").click();
      await button(p,"Resume").click();
      if(i%2) await button(p,"Skip to score").click();
      else await button(p,"Ultra fast").click();
      await expect(p.locator(".score-strip")).toBeVisible({timeout:10000});
      await fits(p);
    }));
    const filenames = new Set<string>();
    for (const [i,f] of room.fixtures.entries()) {
      await desktop.locator(".mp-bracket button").nth(i).click();
      const [file]=await Promise.all([desktop.waitForEvent("download"),button(desktop,"Download scorecard").click()]);
      filenames.add(file.suggestedFilename());
      const path=info.outputPath("match-"+(i+1)+".txt");
      await file.saveAs(path);
      expect(await readFile(path,"utf8")).toContain(team[f.home]+" vs "+team[f.away]);
    }
    expect(filenames.size).toBe(3);
    await host.reload();
    await expect(host.locator(".mp-winner h2")).toHaveText(team[final.winner]);
    await host.getByRole("link",{name:"New room"}).click();
    await host.getByRole("link",{name:/Return to room/}).click();
    await expect(host.locator(".mp-winner h2")).toHaveText(team[final.winner]);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(sessions.map(context=>context.close()));
    await Promise.all([firefox.close(),webkit.close()]);
  }
});
