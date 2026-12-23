// Real-time recording of the game's own synthesised engine, wind and horn, through a private null sink. Picture is not used.
import { spawn } from "node:child_process"; import { once } from "node:events"; import { openGame, SINK } from "./browser.mjs"; import { installDriver } from "./driver.mjs";
process.env.TRAILER_SINK = SINK;
const out = new URL("../../audio/sound-effects/", import.meta.url).pathname;
const takes = { // name: [vehicle, seconds, steps, keys]
  "engine-gt": ["electric-gt", 9, [{ at: 0, lane: -0.64, kmh: 125, boost: true }]], "engine-v8": ["muscle-car", 9, [{ at: 0, lane: -0.64, kmh: 125, boost: true }]],
  "engine-bike": ["sport-motorcycle", 9, [{ at: 0, lane: -0.64, kmh: 150, boost: true }]], "horn-auto": ["auto-rickshaw", 3, [{ at: 0, lane: 0, kmh: 20 }], "h"],
};
const { context, page } = await openGame({ quality: "low" });
try {
  await page.evaluate(installDriver); await page.getByRole("button", { name: "Start driving" }).click(); await page.waitForTimeout(1500);
  for (const [name, [vehicle, secs, steps, key]] of Object.entries(takes)) {
    await page.evaluate(async v => { window.trailerStop(); const e = window.chennaiDrive; await e.select(v); await e.chooseSpawn("marina"); }, vehicle);
    await page.locator("canvas[aria-label='Driving canvas']").focus(); await page.waitForTimeout(700);
    const rec = spawn("ffmpeg", ["-v", "error", "-y", "-f", "pulse", "-i", `${SINK}.monitor`, "-t", String(secs), "-ar", "48000", `${out}${name}.wav`], { stdio: "inherit" });
    await page.waitForTimeout(300); await page.evaluate(s => window.trailerDrive(s), steps);
    if (key) { await page.waitForTimeout(700); await page.keyboard.press(key); }
    await once(rec, "exit"); console.log(name, await page.evaluate(() => Math.round(window.chennaiDriveDiagnostics().speed * 3.6)), "km/h at end");
  }
} finally { await context.close(); }
