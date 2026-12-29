import {test,expect,type Page} from "@playwright/test";

const button = (page:Page,name:string) => page.getByRole("button",{name,exact:true});
async function fits(page: Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const cup of [false,true]) test(cup ? "laptop and phone play a password-protected Classic Full Cup" :
  "laptop and phone share a Blind final from invite through replay",async ({page,browser,baseURL}, info)=>{
  test.setTimeout(115000);
  const phone = await browser.newPage({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors:string[] = [];
  for(const client of [page,phone]) client.on("pageerror",err=>errors.push(err.message));
  try {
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
    await page.getByLabel("Team name").fill("Goa");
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
    await phone.getByLabel("Team name").fill("Mumbai");
    await button(phone,"Join room").click();
    await button(phone,"Mark ready").click();
    await button(page,"Set formation").click();
    await button(page,"Apply formation").click();
    await button(page,"Mark ready").click();
    await expect(button(page,"Start draft")).toBeEnabled();
    await page.screenshot({path:info.outputPath("lobby.png"),fullPage:true});
    await button(page,"Start draft").click();
    for(let i=0;i<22;i++) {
      const active = i%2 ? phone : page;
      await button(active,"Roll squad").click();
      if (!i) {
        await button(page,"Re-roll (3)").click();
        await expect(button(page,"Re-roll (2)")).toBeVisible();
        await page.reload();
        await expect(button(page,"Re-roll (2)")).toBeVisible();
        await page.screenshot({path:info.outputPath("draft.png"),fullPage:true});
      }
      const option = active.getByRole("button",{name:/^Pick .* at No\. /}).first();
      await expect(option).toBeVisible();
      if(cup) await expect(active.locator(".mp-rating").first()).toBeVisible();
      else await expect(active.locator(".mp-rating")).toHaveCount(0);
      if(i===1) {
        await fits(phone);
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
        await fixtures.last().click();
        await expect(client.locator(".mp-match h2")).toHaveText("Final");
      }
      await expect(client.getByRole("table",{name:/ · (Batting|Bowling)$/})).toHaveCount(4);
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
