import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { approach } from "../src/world/landmarks";

test("streams Chennai, drives with ambient traffic and routes across the city", async ({page},info)=>{
  test.skip(!existsSync("public/world/generated/manifest.json"),"Generate the local Chennai dataset to run the city scenario.");
  const errors: string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  // Every vehicle shares one texture decoder.
  page.on("console",message=>{ if(message.text().includes("KTX2Loader")) errors.push(message.text()); });
  await page.goto("/play?diagnostics=1");
  await expect(page.getByRole("button",{name:"Start driving"})).toBeEnabled({timeout:35000});
  expect(await page.evaluate(()=>window.chennaiDriveDiagnostics?.().city)).toBe(true);
  expect(await page.evaluate(()=>window.chennaiDriveDiagnostics?.().licensed)).toBe(true);
  await page.getByRole("button",{name:"Start driving"}).click();
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(()=>{
      const state=window.chennaiDriveDiagnostics?.();
      return !!state && state.distance>12 && state.tiles>1 && state.traffic>1;
    });
  } finally {
    await page.keyboard.up("w");
  }
  await expect(page.getByRole("button",{name:"Open Chennai city map"})).toBeVisible();
  await page.screenshot({path:info.outputPath("chennai-marina.png")});
  await page.keyboard.press("m");
  await expect(page.getByRole("dialog",{name:"Chennai"})).toBeVisible();
  // Picking a place goes straight to it, facing the entrance.
  await page.getByRole("searchbox").fill("Chennai Central");
  await page.getByRole("list",{name:"Places"}).getByRole("button").first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0,{timeout:20000});
  const [x,z]=approach(-946,-12754);
  const spot=await page.evaluate(()=>window.chennaiDriveDiagnostics!());
  expect(Math.hypot(spot.x-x,spot.z-z)).toBeLessThan(3);
  await page.screenshot({path:info.outputPath("chennai-central.png")});
  await page.keyboard.press("m");
  await page.getByRole("button",{name:"Set a route"}).click();
  await page.getByRole("searchbox").fill("Adyar");
  await page.getByRole("list",{name:"Places"}).getByRole("button").first().click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(/Route.*km/, {timeout:20000});
  await page.screenshot({path:info.outputPath("chennai-city-route.png")});
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});
