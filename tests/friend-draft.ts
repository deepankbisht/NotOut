import {expect, type Page} from "@playwright/test";

export async function draftFriendXI(page: Page, useChanges = false) {
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  const controls = page.getByRole("group",{name:"Change squad"});
  const team = button("Change team");
  const year = button("Change year");
  await expect(button("Quick fill")).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.getByLabel("Franchise and season")).toHaveCount(0);
  await expect(page.getByLabel("Or play with a Season XI")).toHaveCount(0);
  for (let i=0;i<11;i++) {
    await button("Roll squad").click();
    await expect(controls).toBeVisible();
    if (i===0) {
      await expect(controls).toContainText("3 changes left");
      if (useChanges) {
        const mark=page.locator(".squad-banner .team-mark");
        const season=page.locator(".squad-title span");
        const club=await mark.innerText();
        const original=(await season.textContent())!;
        // A franchise such as Kochi may only have played one year.
        if (await year.isEnabled()) {
          await year.click();
          await expect(controls).toContainText("2 changes left");
          await expect(mark).toHaveText(club);
          await expect(season).not.toHaveText(original);
        } else {
          await team.click();
          await expect(controls).toContainText("2 changes left");
          await expect(mark).not.toHaveText(club);
          await expect(season).toHaveText(original);
        }
        for (const left of [1,0]) {
          const current=await mark.innerText(), kept=(await season.textContent())!;
          await team.click();
          await expect(controls).toContainText(left+" change");
          await expect(mark).not.toHaveText(current);
          await expect(season).toHaveText(kept);
        }
      }
    }
    if (useChanges) {
      await expect(team).toBeDisabled();
      await expect(year).toBeDisabled();
    }
    await page.getByRole("table",{name:/player roster/}).getByRole("button",{name:/^Select /,disabled:false}).first().click();
    await page.getByRole("group",{name:/Available batting slots/}).getByRole("button").first().click();
    await expect(controls).toHaveCount(0);
  }
  await expect(page.getByRole("heading",{name:"Draft complete"})).toBeVisible();
}
