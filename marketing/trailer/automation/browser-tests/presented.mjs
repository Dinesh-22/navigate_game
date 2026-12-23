// Counts frames that really reach the screen: x11grab for 5 s at 60 Hz, then distinct frames via mpdecimate.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync } from "node:fs";
import { chromium } from "playwright";
const run = promisify(execFile), T = process.env.TRAILER_TMP;
const nv = { __NV_PRIME_RENDER_OFFLOAD: "1", __GLX_VENDOR_LIBRARY_NAME: "nvidia", __VK_LAYER_NV_optimus: "NVIDIA_only", VK_ICD_FILENAMES: "/usr/share/vulkan/icd.d/nvidia_icd.json" };
const vk = ["--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"];
const configs = { vulkanEnv: [nv, vk], vulkanIgnoreList: [nv, [...vk, "--ignore-gpu-blocklist"]], glEnv: [nv, []], glIgnoreList: [nv, ["--ignore-gpu-blocklist"]] };
for (const name of (process.argv[2] ?? Object.keys(configs).join()).split(",")) {
  const [env, args] = configs[name], errors = [];
  const c = await chromium.launchPersistentContext(mkdtempSync(`${T}/p-`), { executablePath: "/usr/bin/google-chrome", headless: false, viewport: null, ignoreDefaultArgs: ["--enable-automation", "--enable-unsafe-swiftshader"], env: { ...process.env, ...env },
    args: ["--kiosk", "--window-position=0,0", "--window-size=1920,1080", "--force-device-scale-factor=1", "--no-first-run", "--enable-unsafe-webgpu", ...args] });
  try {
    const page = c.pages()[0]; page.on("console", m => { if (["error", "warning"].includes(m.type())) errors.push(m.text().slice(0, 160)); });
    await page.goto("https://chennai-drive.vercel.app/play?diagnostics=1&quality=high");
    await page.getByRole("button", { name: "Start driving" }).click({ timeout: 25000 });
    await page.waitForTimeout(2500); await page.evaluate(() => window.chennaiDrivePilot(true)); await page.waitForTimeout(1500);
    const smi = run("nvidia-smi", ["--query-gpu=utilization.gpu,memory.used,power.draw", "--format=csv,noheader"]);
    const raf = page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }); return new Promise(d => { let n = 0; const s = performance.now(); (function f(t) { n++; if (t - s < 5000) requestAnimationFrame(f); else d({ vendor: a?.info.vendor, arch: a?.info.architecture, raf: n / 5 }); })(s); }); });
    const file = `${T}/pres-${name}.mkv`;
    await run("ffmpeg", ["-v", "error", "-y", "-f", "x11grab", "-framerate", "60", "-video_size", "1920x1080", "-draw_mouse", "0", "-i", `${process.env.DISPLAY}+0,0`, "-t", "5", "-c:v", "h264_nvenc", "-qp", "18", file]);
    const { stderr } = await run("ffmpeg", ["-i", file, "-vf", "mpdecimate=hi=200:lo=100:frac=0.02", "-f", "null", "-"], { maxBuffer: 1e8 });
    console.log(name, JSON.stringify(await raf), "smi", (await smi).stdout.trim(), "distinct frames/5s", [...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1]);
  } catch (e) { console.log(name, "failed:", e.message.split("\n")[0]); await c.pages()[0].screenshot({ path: `${T}/fail-${name}.png` }).catch(() => {}); }
  console.log("  console:", [...new Set(errors)].slice(0, 4)); await c.close();
}
