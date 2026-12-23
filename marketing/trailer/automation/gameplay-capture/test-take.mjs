// End-to-end check: browser, clock, driver and OBS. Records 3 s of game time and compares distinct frames with game steps.
import { execFileSync } from "node:child_process";
import { spawnSync } from "node:child_process";
import { openGame, tagWindow } from "./browser.mjs"; import { installDriver } from "./driver.mjs"; import { connect, record, setScene } from "../obs-control/obs.mjs";
const obs = await connect(); console.log("obs", (await obs.call("GetVersion")).obsVersion);
const { context, page, errors } = await openGame({ quality: "film" });
try {
  console.log("window:", await setScene(obs, await tagWindow(page)));
  await page.evaluate(installDriver); await page.getByRole("button", { name: "Start driving" }).click();
  await page.waitForTimeout(3500);
  await page.evaluate(() => { window.trailerDrive([{ at: 0, lane: 0.3, kmh: 80 }]); });
  await page.waitForTimeout(3000);
  let steps;
  await page.evaluate(() => window.trailerClock.freeze(50)); await page.waitForTimeout(400);
  const file = await record(obs, async () => { await page.waitForTimeout(500); steps = await page.evaluate(() => window.trailerClock.run(180)); await page.waitForTimeout(400); });
  await page.evaluate(() => window.trailerClock.stop());
  const r = spawnSync("ffmpeg", ["-i", file, "-vf", "mpdecimate=hi=200:lo=100:frac=0.02", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1e8 }).stderr;
  console.log({ file, steps, distinct: [...r.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1], errors, stats: await obs.call("GetStats").then(s => [s.renderSkippedFrames, s.outputSkippedFrames]) });
  console.log(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate,pix_fmt", "-of", "compact", file], { encoding: "utf8" }));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-sseof", "-1", "-i", file, "-frames:v", "1", `${process.env.TRAILER_TMP}/test-take.png`]);
} finally { await context.close(); await obs.disconnect(); }
