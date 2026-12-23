// node takes.mjs preview|record [names]. Preview runs in real time and saves four stills per shot. Record uses OBS and the fixed-step clock.
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { openGame, tagWindow } from "./browser.mjs"; import { installDriver } from "./driver.mjs"; import { SHOTS } from "./shots.mjs"; import { connect, record, setScene } from "../obs-control/obs.mjs";
const [mode, list] = process.argv.slice(2), names = list ? list.split(",") : Object.keys(SHOTS);
const raw = new URL("../../source-footage/raw/", import.meta.url).pathname, stills = `${process.env.TRAILER_TMP}/preview`; mkdirSync(stills, { recursive: true });
const obs = mode === "record" ? await connect() : undefined;
const { context, page, errors } = await openGame({ quality: "film" });
const canvas = page.locator("canvas[aria-label='Driving canvas']");
try {
  const tag = await tagWindow(page); if (obs) await setScene(obs, tag, process.env.TRAILER_SINK);
  await page.evaluate(installDriver); let started = false;
  for (const name of names) {
    if (mode === "record" && process.env.RESUME && existsSync(`${raw}${name}.json`)) continue;
    const s = SHOTS[name], place = s.place;
    if (s.scene === "garage") {
      if (started) { await page.reload(); await page.getByRole("button", { name: "Start driving" }).waitFor({ timeout: 60000 }); await tagWindow(page, tag); await page.evaluate(installDriver); started = false; }
      await page.getByRole("combobox", { name: "Time of day" }).selectOption(s.time);
      await page.getByRole("button", { name: "Chilli red" }).click(); await page.mouse.move(1919, 1079); await page.waitForTimeout(3000);
    } else {
    if (!started) { await page.getByRole("button", { name: "Start driving" }).click(); started = true; await page.waitForTimeout(3000); }
    const ok = await page.evaluate(async ([s, place]) => {
      const e = window.chennaiDrive; window.trailerStop(); e.setTime(s.time); e.setCamera("Chase"); await e.select(s.vehicle); if (s.paint !== undefined) e.setPaint(s.paint);
      const arrived = typeof place === "string" ? (await e.chooseSpawn(place), true) : await e.travel(place[0], place[1]);
      e.setCamera(s.camera); return arrived;
    }, [s, place]);
    await canvas.focus();
    if (await page.evaluate(() => document.querySelector(".game").dataset.photo === "true") === Boolean(s.hud)) await page.keyboard.press("p");
    await page.waitForTimeout(2500);
    await page.mouse.move(960, 540);
    // Wheel zoom persists between shots, so return it to neutral first.
    await page.mouse.wheel(0, -4000); await page.waitForTimeout(50); await page.mouse.wheel(0, Math.log(1 / 0.55) / 0.0009 + (s.zoom ?? 0) * 100);
    await page.evaluate(s => window.trailerDrive(s.steps, { orbit: s.orbit }), s);
    if (s.drag || s.orbit) { await page.mouse.down(); await page.mouse.move(960 + (s.drag?.[0] ?? 0), 540 + (s.drag?.[1] ?? 0), { steps: 6 }); }
    // Moving shots only roll once the car has clean road at speed. Otherwise respawn, which reshuffles traffic, and try again.
    const goal = Math.max(...s.steps.filter(x => x.at <= s.warm).map(x => x.kmh));
    for (let attempt = 1; ; attempt++) {
      await page.waitForTimeout(Math.max(0, s.warm - 1.2) * 1000);
      const a = await page.evaluate(() => window.chennaiDriveDiagnostics()); await page.waitForTimeout(Math.min(s.warm, 1.2) * 1000);
      const b = await page.evaluate(() => window.chennaiDriveDiagnostics());
      if (goal < 41 || (b.collisions === a.collisions && b.speed * 3.6 > goal * 0.8)) break;
      if (attempt === 8) { console.log(name, "no clean start in 8 tries"); break; }
      await page.evaluate(async ([s, place]) => { window.trailerStop(); const e = window.chennaiDrive; typeof place === "string" ? await e.chooseSpawn(place) : await e.travel(place[0], place[1]); await new Promise(r => setTimeout(r, 250 + Math.random() * 900)); window.trailerDrive(s.steps, { orbit: s.orbit }); }, [s, place]);
    }
    if (!ok) throw new Error(`No arrival for ${name}`);
    }
    const before = await page.evaluate(() => window.chennaiDriveDiagnostics());
    const press = async at => { for (const [t, key] of s.keys ?? []) if (Math.abs(t - at) < 1e-6) {
      if (key.startsWith("click:")) { await page.getByRole("button", { name: key.slice(6) }).click({ noWaitAfter: true }); started = true; }
      else if (key.startsWith("type:")) await page.keyboard.type(key.slice(5)); else await page.keyboard.press(key);
    } };
    if (mode === "preview") {
      const marks = [...new Set([0, s.secs / 3, s.secs * 2 / 3, s.secs, ...(s.keys ?? []).map(k => k[0])])].sort((a, b) => a - b); let t = 0, n = 0;
      for (const m of marks) { await page.waitForTimeout(Math.max(0, (m - t) * 1000)); t = m; if ([0, s.secs / 3, s.secs * 2 / 3, s.secs].includes(m)) await page.screenshot({ path: `${stills}/${name}-${n++}.jpg`, type: "jpeg", quality: 70 }); await press(m); }
    } else {
      await page.evaluate(() => window.trailerClock.freeze(42)); await page.waitForTimeout(350);
      const cuts = [...(s.keys ?? []).map(k => k[0]), s.secs]; let done = 0;
      const file = await record(obs, async () => {
        await page.waitForTimeout(400);
        for (const c of cuts) { const f = Math.round(c * 60) - done; done += f; await page.evaluate(f => window.trailerClock.run(f), f); await press(c); }
        await page.waitForTimeout(350);
      });
      const log = await page.evaluate(() => { window.trailerClock.stop(); return window.trailerClock.log; });
      const target = `${raw}${name}.mkv`; if (existsSync(target)) renameSync(target, `${raw}../rejected/${name}-${Date.now()}.mkv`);
      renameSync(file, target); writeFileSync(`${raw}${name}.json`, JSON.stringify({ name, frames: done, log, recorded: new Date().toISOString(), shot: s }, null, 1));
    }
    const i = await page.evaluate(() => window.chennaiDriveDiagnostics());
    if (s.drag || s.orbit) await page.mouse.up();
    if (s.scene === "map") { await page.keyboard.press("Escape"); const b = page.getByRole("button", { name: /^Close/ }); if (await b.count()) await b.first().click(); }
    console.log(name.padEnd(13), `${Math.round(before.speed * 3.6)}→${Math.round(i.speed * 3.6)} km/h`, `moved ${Math.round(i.distance - before.distance)} m`, i.cameraMode, i.vehicle, `hits ${i.collisions - before.collisions}`, `at ${Math.round(i.x)},${Math.round(i.z)}`);
  }
  console.log("errors", errors);
} finally { await context.close(); await obs?.disconnect(); }
