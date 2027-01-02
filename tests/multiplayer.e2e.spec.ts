import {test,expect,type Page} from "@playwright/test";
import {changeRoom, newRoom, roomView} from "../lib/room-engine";

const button = (page:Page,name:string) => page.getByRole("button",{name,exact:true});
async function fits(page: Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("private lobby handles invalid links, reconnection, setup edits, host handoff and closure", async ({page,browser,baseURL})=>{
  const phone = await browser.newPage({baseURL, viewport:{width:360,height:740}, isMobile:true,hasTouch:true});
  try {
    await page.goto("/multiplayer");
    const cup = page.getByRole("button",{name:/Full Cup/});
    await cup.click();
    await button(page,"8").click();
    await cup.click();
    await expect.soft(button(page,"8")).toHaveAttribute("aria-pressed","true",{timeout:400});
    await expect(page.getByLabel("Team name")).toHaveCount(0);
    await page.getByLabel("Room password").fill("monsoon");
    await button(page,"Create multiplayer room").click();
    const invite = page.getByLabel("Invite link");
    await expect(invite).toHaveValue(/room=[A-Z2-9]{7}$/);
    const url = await invite.inputValue();
    await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
    await button(page,"Copy invite").click();
    await expect(button(page,"Copied")).toBeVisible();
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(url);
    await phone.goto(url+"X");
    await expect.soft(phone.locator(".mp [role=alert]")).toContainText("seven-character",{timeout:1500});
    await phone.goto(url);
    await expect(phone.locator(".mp [role=alert]")).toContainText("password");
    await expect(phone.getByLabel("Team name")).toHaveCount(0);
    await phone.getByLabel("Room password").fill("incorrect");
    await button(phone,"Join room").click();
    await expect(phone.locator(".mp [role=alert]")).toContainText("Incorrect");
    await phone.getByLabel("Room password").fill("monsoon");
    await button(phone,"Join room").click();
    await expect(page.locator(".mp-teams")).toContainText("Player 2");
    await phone.context().setOffline(true);
    await expect(phone.getByText(/Reconnecting/)).toBeVisible();
    await button(page,"Mark ready").click();
    await expect(page.locator(".mp-teams")).toContainText("Ready");
    await phone.context().setOffline(false);
    await expect(phone.locator(".mp-teams")).toContainText("Ready");
    await expect(phone.getByText(/Reconnecting/)).toHaveCount(0);
    await button(phone,"Set formation").click();
    await button(phone,"Apply formation").click();
    await button(phone,"Edit formation").click();
    await button(phone,"Use flexible XI").click();
    await button(page,"Leave room").click();
    await expect(button(phone,"Start draft")).toBeDisabled();
    await expect(phone.locator(".mp-teams li")).toHaveCount(1);
    await expect(button(page,"Create multiplayer room")).toBeVisible();
    await phone.reload();
    await expect(button(phone,"Start draft")).toBeDisabled();
    await button(phone,"Leave room").click();
    await expect(button(phone,"Create multiplayer room")).toBeVisible();
    await page.goto(url);
    await expect(page.locator(".mp [role=alert]")).toContainText(/closed|expired/);
    await button(page,"Create room").click();
    await expect.soft(page.locator(".mp [role=alert]")).toHaveCount(0,{timeout:500});
  } finally {await phone.close();}
});

test("mobile XI navigation returns the keyboard and the whole squad heading to the draft", async ({page}) => {
  const room = newRoom("ABCDEFG", "host", {size: 2, seconds: 30, blind: false});
  const play = (seat: number, action: string, fields = {}) =>
    changeRoom(room, seat, {action, ...fields}, async () => {throw new Error("Unexpected match");}, "guest");
  await play(-1, "join");
  for (const seat of [0, 1]) await play(seat, "ready", {plan: "balanced"});
  await play(0, "start");
  await play(0, "roll");
  await page.route("**/api/rooms?*", route => route.fulfill({json: {room: roomView(room, 0)}}));
  await page.setViewportSize({width: 375, height: 812});
  await page.goto("/multiplayer?room=ABCDEFG");
  const view = page.getByRole("link", {name: "View my XI"});
  const back = button(page, "Back to draft");
  for (const theme of ["night", "pavilion"]) {
    if (theme === "pavilion") await button(page,"Switch to Light mode").click();
    await view.focus();
    await page.keyboard.press("Enter");
    await expect(back).toBeInViewport();
    await expect(back).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".mp-franchise")).toBeInViewport({ratio: 0.99});
    await expect(view).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.querySelector(".mp-franchise")!.getBoundingClientRect().top >=
      document.querySelector(".mp-turn")!.getBoundingClientRect().bottom)).toBe(true);
    await page.keyboard.press("Tab");
    await expect(page.locator(".mp-draft :focus")).toHaveCount(1);
    expect(new URL(page.url()).hash).toBe("");
  }
});

test("a returning player sees who locked a cricketer from another season and can only pick someone else", async ({page}) => {
  const room = newRoom("ABCDEFG", "host", {size: 2, seconds: 30, blind: true});
  room.seed = "locked-0";
  const play = (i: number, action: string, fields = {}) =>
    changeRoom(room, i, {action, ...fields}, async () => {throw new Error("Unexpected match");}, "guest");
  await play(-1, "join");
  for (const i of [0, 1]) await play(i, "ready", {plan: "balanced"});
  await play(0, "start");
  await play(0, "roll");
  await play(0, "pick", {id: "csk-2021-4a8a2e3b", position: 4});
  await play(1, "roll");
  // A stale choice in a restored view must not become a clickable button.
  room.options!["rps-2017-4a8a2e3b"] = [4];
  await page.route("**/api/rooms?*", route => route.fulfill({json: {room: roomView(room, 1)}}));
  await page.goto("/multiplayer?room=ABCDEFG");
  for (const width of [390, 1366]) {
    await page.setViewportSize({width, height: 844});
    const locked = page.getByLabel("Already drafted");
    await expect(locked).toContainText("MS Dhoni");
    await expect(locked).toContainText("Player 1");
    await expect(locked).toContainText("CSK 2021");
    await expect(page.getByRole("button", {name: /^Pick MS Dhoni /})).toHaveCount(0);
    await expect(page.getByRole("button", {name: /^Pick .* at No\. /}).first()).toBeEnabled();
    await fits(page);
  }
});

for (const cup of [false,true]) test(cup ? "laptop and phone play a password-protected Classic Full Cup" :
  "laptop and phone share a Blind final from invite through replay",async ({page,browser,baseURL}, info)=>{
  test.setTimeout(115000);
  const phone = await browser.newPage({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors:string[] = [];
  for(const client of [page,phone]) client.on("pageerror",err=>errors.push(err.message));
  try {
    if (!cup) await page.clock.install();
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/");
    await page.getByRole("navigation").getByRole("link",{name:/Multiplayer/}).click();
    await expect(page.getByRole("heading",{name:"Multiplayer"})).toBeVisible();
    await page.screenshot({path:info.outputPath("setup.png"),fullPage:true});
    if (cup) {
      await page.getByRole("button",{name:/Full Cup/}).click();
      await button(page,"8").click();
      await button(page,"45s").click();
      await page.getByLabel("Room password").fill("powerplay");
    } else await button(page,"Blind").click();
    await button(page,"Create multiplayer room").click();
    await expect(page.getByRole("heading",{name:"Room lobby"})).toBeVisible();
    const invite = page.getByLabel("Invite link");
    await expect(invite).toHaveValue(/multiplayer\?room=[A-Z2-9]{7}/);
    if (cup) {
      await phone.goto("/multiplayer");
      await button(phone,"Join with code").click();
      await phone.getByLabel("Room code").fill(new URL(await invite.inputValue()).searchParams.get("room")!);
      await phone.getByLabel("Room password").fill("powerplay");
    } else await phone.goto(await invite.inputValue());
    await phone.getByRole("button",{name:"Switch to Light mode"}).click();
    await button(phone,"Join room").click();
    await button(phone,"Mark ready").click();
    await button(page,"Set formation").click();
    await button(page,"Apply formation").click();
    await button(page,"Mark ready").click();
    await expect(button(page,"Start draft")).toBeEnabled();
    await page.screenshot({path:info.outputPath("lobby.png"),fullPage:true});
    await button(page,"Start draft").click();
    if (!cup) {
      await expect(button(page,"Roll squad")).toBeVisible();
      await page.clock.fastForward(35000);
      await expect(page.getByText("Extra time")).toBeVisible();
      await expect(button(page,"Roll squad")).toBeEnabled();
    }
    for(let i=0;i<22;i++) {
      const active = i%2 ? phone : page;
      await button(active,"Roll squad").click();
      if (!i) {
        await button(page,"Change team").click();
        await expect(page.locator(".squad-changes")).toContainText("2 changes left");
        await page.reload();
        await expect(page.locator(".squad-changes")).toContainText("2 changes left");
        await expect(button(page,"Change year")).toBeVisible();
        await page.screenshot({path:info.outputPath("draft.png"),fullPage:true});
      }
      const option = active.getByRole("button",{name:/^Pick .* at No\. /}).first();
      await expect(option).toBeVisible();
      if(cup) await expect(active.locator(".mp-rating").first()).toBeVisible();
      else await expect(active.locator(".mp-rating")).toHaveCount(0);
      if(i===1) {
        await fits(phone);
        const xi = phone.locator(".mp-teams details").first();
        await xi.locator("summary").click();
        await expect(xi.locator(".mp-xi b")).toHaveCount(1);
        await xi.locator("summary").click();
        await phone.screenshot({path:info.outputPath("phone-draft.png"),fullPage:true});
      }
      await option.click();
    }
    for(const client of [page,phone]) {
      await expect(button(client,"Confirm XI")).toBeDisabled();
      await client.getByRole("combobox",{name:"Captain",exact:true}).selectOption({index:1});
      await fits(client);
      await button(client,"Confirm XI").click();
    }
    for(const client of [page,phone]){
      await expect(client.getByRole("heading",{name:cup ? "Full Cup" : "IPL Final",exact:true})).toBeVisible();
      if(cup) {
        const fixtures = client.locator(".mp-bracket button");
        await expect(fixtures).toHaveCount(7);
        await fixtures.first().click();
        await expect(client.locator(".mp-match h2")).toHaveText("Quarterfinal");
        await button(client,"View final").click();
        await expect(client.locator(".mp-match h2")).toHaveText("Final");
        await expect(client.locator(".score-strip")).toBeInViewport();
      }
      await expect(client.getByRole("table",{name:/ · (Batting|Bowling)$/})).toHaveCount(4);
      await expect(client.locator(".match-factors")).toContainText("fewer than 2 points");
      await fits(client);
    }
    expect(await phone.locator(".score-strip").innerText()).toBe(await page.locator(".score-strip").innerText());
    await phone.screenshot({path:info.outputPath("phone-result.png"),fullPage:true});
    await page.screenshot({path:info.outputPath("result.png"),fullPage:true});
    await button(page,"Replay match").click();
    await button(page,"Ultra fast").click();
    await expect(page.locator(".score-strip")).toBeVisible();
    await page.reload();
    await expect(page.locator(".score-strip")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await phone.close();
  }
});
