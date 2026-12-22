// Fixed-camera captures: node tests/shots.mjs <output directory> [name,name]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "test-results/shots";
const only = process.argv[3]?.split(",");
const hardware = process.env.CHENNAI_GPU === "hardware";
mkdirSync(out, { recursive: true });
// name: [eye, target, time of day]
const views = {
  coast: [[-433, 2.9, -8885], [-420, 2, -8960]],
  lighthouse: [[-590, 3, -7975], [-535, 20, -8040]],
  residential: [[-1013, 2.2, -8833], [-975, 3, -8828]],
  commercial: [[-1290, 2.4, -8700], [-1240, 4, -8720]],
  facade: [[-1005, 3, -8835], [-1000, 6, -8815]],
  junction: [[-470, 12, -8700], [-440, 0, -8760]],
  aerial: [[-250, 190, -8450], [-800, 0, -8950]],
  beach: [[-300, 2.2, -8900], [-150, 1.5, -9010]],
  golden: [[-438, 2.6, -8840], [-425, 3, -8920], "golden"],
  shore: [[-98, 2.4, -8900], [-55, 0.5, -8990]],
  annanagar: [[-7457, 2.6, -12950], [-7457, 3, -13010]],
  kathipara: [[-8560, 26, -4440], [-8680, 0, -4500]],
  evening: [[-433, 2.9, -8885], [-420, 2, -8960], "night"],
};
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  headless: process.env.CHENNAI_HEADED !== "1",
  args: hardware
    ? ["--enable-unsafe-webgpu", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"]
    : ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", error => console.log("page error:", error.message));
  page.on("console", message => { if (message.type() === "error" && !message.text().includes("ERR_FAILED")) console.log("console:", message.text().slice(0, 400)); });
  const url = new URL("/play?diagnostics=1", process.env.CHENNAI_URL ?? "http://127.0.0.1:4173");
  if (process.env.CHENNAI_RENDERER) url.searchParams.set("renderer", process.env.CHENNAI_RENDERER);
  // Keep runs repeatable and off the third-party speed feed.
  await page.route(route => route.hostname !== "127.0.0.1", route => route.abort());
  if (process.env.CHENNAI_QUALITY) url.searchParams.set("quality", process.env.CHENNAI_QUALITY);
  await page.goto(url.href);
  const start = page.getByRole("button", { name: "Start driving" });
  await start.waitFor({ timeout: 25000 });
  await page.screenshot({ path: `${out}/garage.png` });
  await page.addStyleTag({ content: ".garage,.scene-scrim,.topbar,.bottom-bar{opacity:0!important}" });
  let current = "morning";
  for (const [name, [eye, at, time = "morning"]] of Object.entries(views)) {
    if (only && !only.includes(name)) continue;
    if (time !== current) {
      await page.getByRole("combobox", { name: "Time of day" }).selectOption(time, { force: true });
      current = time;
    }
    await page.evaluate(([a, b]) => window.chennaiDriveView(a, b), [eye, at]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}.png` });
    const s = await page.evaluate(() => window.chennaiDriveDiagnostics());
    console.log(name, s.backend, "draws", s.drawCalls, "tris", s.triangles, "tiles", s.tiles);
  }
} finally {
  await browser.close();
}
