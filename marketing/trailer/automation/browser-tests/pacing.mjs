// Frame pacing by launch configuration, 6 s each. Isolates presentation cost from game cost.
import { chromium } from "playwright";
const nv = { __NV_PRIME_RENDER_OFFLOAD: "1", __GLX_VENDOR_LIBRARY_NAME: "nvidia", __VK_LAYER_NV_optimus: "NVIDIA_only", VK_ICD_FILENAMES: "/usr/share/vulkan/icd.d/nvidia_icd.json" };
const vk = ["--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"], win = (x, w = 1920, h = 1080) => ["--kiosk", `--window-position=${x},0`, `--window-size=${w},${h}`];
const configs = {
  vulkanLaptop: { args: [...vk, ...win(1920)] },
  glHdmi: { args: win(0) },
  glNvLaptop: { args: ["--use-angle=gl", ...win(1920)] },
  vulkanNoVsync: { args: [...vk, "--disable-gpu-vsync", ...win(0)] },
  vulkanHeadless: { args: [...vk, "--window-size=1920,1080"], headless: true },
};
for (const [name, c] of Object.entries(configs)) {
  if (process.argv[2] && !process.argv[2].split(",").includes(name)) continue;
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: Boolean(c.headless), env: { ...process.env, ...nv }, args: ["--enable-unsafe-webgpu", "--force-device-scale-factor=1", ...c.args] }).catch(e => console.log(name, e.message.slice(0, 200)));
  if (!b) continue;
  try {
    const page = await (await b.newContext({ viewport: c.headless ? { width: 1920, height: 1080 } : null })).newPage();
    await page.goto("https://chennai-drive.vercel.app/play?diagnostics=1&quality=high");
    await page.getByRole("button", { name: "Start driving" }).click({ timeout: 40000 });
    await page.waitForTimeout(2500); await page.evaluate(() => window.chennaiDrivePilot(true));
    const r = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }); return new Promise(done => { const t = [], c = []; let last = 0, s = performance.now(); (function f(n) { if (last) t.push(n - last); last = n; c.push(window.chennaiDriveDiagnostics().cpuMs); if (n - s < 6000) requestAnimationFrame(f); else { t.sort((x, y) => x - y); done({ gpu: a?.info.vendor, fps: +(1000 * t.length / t.reduce((x, y) => x + y)).toFixed(1), median: t[t.length >> 1], p99: t[Math.floor(t.length * .99)], cpu: +(c.reduce((x, y) => x + y) / c.length).toFixed(1), backend: window.chennaiDriveDiagnostics().backend }); } })(performance.now()); }); });
    console.log(name, JSON.stringify(r));
  } catch (e) { console.log(name, "failed", e.message.slice(0, 200)); } finally { await b.close(); }
}
