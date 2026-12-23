// Visits candidate locations and saves one HUD-free frame of each: node scout.mjs [name,name]
import { mkdirSync } from "node:fs";
import { openGame } from "./browser.mjs";
const out = `${process.env.TRAILER_TMP}/scout`; mkdirSync(out, { recursive: true });
const places = {
  marinaGolden: ["spawn:marina", "golden"], marinaNight: ["spawn:marina", "night"], central: [[-946, -12754], "golden"], ripon: [[-1367, -12703], "morning"], highcourt: [[473, -13348], "golden"],
  kapali: [[-1566, -7374], "morning"], kapaliGolden: [[-1566, -7374], "golden"], santhome: [[-710, -7364], "morning"], chepauk: [[-285, -10730], "golden"], senate: [[-142, -10844], "golden"], egmore: [[-2452, -12262], "midday"],
  lic: [[-1870, -10778], "night"], centralNight: [[-946, -12754], "night"], stadium: [[-542, -10599], "midday"], parthasarathy: [[-846, -9615], "golden"], vadapalani: [[-7664, -9526], "morning"], fort: [[263, -12640], "morning"],
  victory: [[124, -11781], "golden"], valluvar: [[-4608, -9743], "midday"], mgr: [[80, -10762], "morning"], tidel: [[-3700, -2482], "night"], airport: [[-12770, -1889], "midday"], velankanni: [[-1376, -3446], "golden"], lighthouse: [[-535, -8040], "golden"],
};
const only = process.argv[2]?.split(",");
const { context, page, errors } = await openGame({ quality: "film" });
await page.getByRole("button", { name: "Start driving" }).click();
for (const [name, [where, time]] of Object.entries(places)) {
  if (only && !only.includes(name)) continue;
  const ok = await page.evaluate(async ([w, t]) => { const e = window.chennaiDrive; e.setTime(t); return typeof w === "string" ? (await e.chooseSpawn(w.slice(6)), true) : e.travel(w[0], w[1]); }, [where, time]);
  await page.waitForTimeout(1800);
  if (await page.evaluate(() => document.querySelector(".game").dataset.photo !== "true")) { await page.locator("canvas[aria-label='Driving canvas']").focus(); await page.keyboard.press("p"); await page.waitForTimeout(400); }
  await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 80 });
  const i = await page.evaluate(() => { const i = window.chennaiDriveDiagnostics(); return [i.x | 0, i.z | 0, +i.heading.toFixed(2), i.traffic]; });
  console.log(name, ok, ...i);
}
console.log("errors", errors); await context.close();
