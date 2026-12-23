import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { installClock } from "./clock.mjs";

export const SINK = "chennai_trailer";
/** Visible, borderless Chrome with its own profile, rendering on the NVIDIA GPU through PRIME offload. */
export async function openGame({ x = 0, y = 0, quality = "film", url = "https://chennai-drive.vercel.app/play" } = {}) {
  const profile = `${process.env.TRAILER_TMP}/chrome-profile`;
  mkdirSync(profile, { recursive: true });
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: "/usr/bin/google-chrome", headless: false, viewport: null,
    ignoreDefaultArgs: ["--enable-automation", "--mute-audio"],
    env: { ...process.env, __NV_PRIME_RENDER_OFFLOAD: "1", __GLX_VENDOR_LIBRARY_NAME: "nvidia", __VK_LAYER_NV_optimus: "NVIDIA_only",
      VK_ICD_FILENAMES: "/usr/share/vulkan/icd.d/nvidia_icd.json", ...(process.env.TRAILER_SINK ? { PULSE_SINK: process.env.TRAILER_SINK } : {}) },
    args: ["--kiosk", `--window-position=${x},${y}`, "--window-size=1920,1080", "--force-device-scale-factor=1", "--no-first-run", "--no-default-browser-check", "--hide-crash-restore-bubble",
      "--enable-unsafe-webgpu", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan", "--autoplay-policy=no-user-gesture-required",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
  });
  const page = context.pages()[0] ?? await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(installClock);
  await page.goto(`${url}?diagnostics=1&quality=${quality}`);
  await page.getByRole("button", { name: "Start driving" }).waitFor({ timeout: 90_000 });
  return { context, page, errors };
}

/** Gives the capture window a one-off title, so OBS can never pick up another browser window. */
export async function tagWindow(page, tag = `trailer-capture-${process.pid}-${Date.now()}`) {
  await page.evaluate(t => { document.title = t; new MutationObserver(() => { if (document.title !== t) document.title = t; }).observe(document.head, { childList: true, subtree: true, characterData: true }); }, tag);
  await page.waitForTimeout(600);
  return tag;
}
