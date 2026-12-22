import { chromium } from "@playwright/test";

const baseURL = process.env.MADRAS_URL ?? "http://127.0.0.1:4173";
const backend = process.argv[2] ?? "auto";
const durationMs = 60_000;
const hardware = process.env.MADRAS_GPU === "hardware";
if (!["auto", "webgl"].includes(backend)) throw new Error("Use auto or webgl for the renderer.");

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  headless: process.env.MADRAS_HEADED !== "1",
  args: hardware
    ? ["--enable-unsafe-webgpu", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"]
    : ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const url = new URL("/play", baseURL);
  url.searchParams.set("diagnostics", "1");
  if (process.env.MADRAS_PROFILE === "fixture") url.searchParams.set("fixture", "1");
  if (backend === "webgl") url.searchParams.set("renderer", "webgl");
  await page.goto(url.href);
  await page.getByRole("button", { name: "Start driving" }).click({ timeout: 45_000 });
  const device = await page.evaluate(async () => {
    const renderer = window.madrasDriveDiagnostics().backend;
    if (renderer === "WebGPU") {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
      const info = adapter?.info;
      return info && {
        vendor: info.vendor, architecture: info.architecture, fallback: info.isFallbackAdapter,
      };
    }
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const label = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return label;
  });

  const result = await page.evaluate(async ({ durationMs }) => {
    const canvas = document.querySelector("canvas");
    const dispatch = (code) => canvas.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
    function startRoute() {
      dispatch("KeyR");
      dispatch("KeyW");
    }
    startRoute();
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    startRoute();

    return new Promise((resolve, reject) => {
      const intervals = [];
      const start = performance.now();
      let lastTime = 0;
      let lastFrame = -1;
      let loops = 0;
      let distance = 0;
      let lapStart = start;
      let peakTiles = 0;
      let peakDrawCalls = 0;
      function sample(now) {
        const frame = window.madrasDriveDiagnostics();
        if (frame.mode !== "driving") {
          reject(new Error(`Drive stopped during profiling (${frame.mode})`));
          return;
        }
        if (frame.frames !== lastFrame) {
          if (lastTime > 0) intervals.push(now - lastTime);
          lastFrame = frame.frames;
          lastTime = now;
        }
        peakTiles = Math.max(peakTiles,frame.tiles ?? 0);
        peakDrawCalls = Math.max(peakDrawCalls,frame.drawCalls);
        if (frame.city ? frame.distance >= 135 || now-lapStart >= 11000 : frame.z < -180) {
          distance += frame.distance;
          loops++;
          lapStart = now;
          startRoute();
        }
        if (now - start < durationMs) {
          requestAnimationFrame(sample);
          return;
        }
        canvas.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", bubbles: true }));
        intervals.sort((a, b) => a - b);
        function percentile(fraction) {
          return intervals[Math.max(0, Math.ceil(intervals.length * fraction) - 1)];
        }
        resolve({
          backend: frame.backend,
          framebuffer: `${frame.width}×${frame.height}`,
          samples: intervals.length,
          laps: loops,
          distanceM: Math.round(distance + frame.distance),
          medianFps: Number((1000 / percentile(0.5)).toFixed(1)),
          p95Ms: Number(percentile(0.95).toFixed(1)),
          p99Ms: Number(percentile(0.99).toFixed(1)),
          drawCalls: frame.drawCalls,
          peakDrawCalls,
          peakTiles,
          triangles: frame.triangles,
        });
      }
      requestAnimationFrame(sample);
    });
  }, { durationMs });

  console.log(JSON.stringify({ browser: browser.version(), device, ...result }, null, 2));
} finally {
  await browser.close();
}
