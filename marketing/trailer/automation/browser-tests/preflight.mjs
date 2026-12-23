// Is the game on the NVIDIA GPU, and does it hold 60 FPS at 1080p? Takes about 40 s.
import { openGame } from "../gameplay-capture/browser.mjs";
for (const quality of (process.argv[2] ?? "film,high").split(",")) {
  const { context, page, errors } = await openGame({ quality });
  const adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }); return a && { vendor: a.info.vendor, architecture: a.info.architecture }; });
  await page.getByRole("button", { name: "Start driving" }).click();
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.chennaiDrivePilot(true));
  const r = await page.evaluate(() => new Promise(done => { const t = []; let last = 0, s = performance.now(); (function f(n) { if (last) t.push(n - last); last = n; if (n - s < 10000) requestAnimationFrame(f); else { t.sort((a, b) => a - b); done({ fps: 1000 * t.length / t.reduce((a, b) => a + b), p99: t[Math.floor(t.length * .99)], over20: t.filter(v => v > 20).length, n: t.length }); } })(performance.now()); }));
  const i = await page.evaluate(() => window.chennaiDriveDiagnostics());
  await page.screenshot({ path: `${process.env.TRAILER_TMP}/preflight-${quality}.png` });
  console.log(JSON.stringify({ quality, adapter, ...r, backend: i.backend, size: [i.width, i.height], dist: i.distance, cpu: i.cpuMs, win: await page.evaluate(() => [innerWidth, innerHeight, screenX, screenY]), errors }));
  await context.close();
}
