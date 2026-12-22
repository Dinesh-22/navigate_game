import { chromium } from "@playwright/test";

const baseURL = process.env.CHENNAI_URL ?? "http://127.0.0.1:4173";
const backend = process.argv[2] ?? "auto";
const durationMs = Number(process.env.PROFILE_SECONDS ?? 120) * 1000;
const hardware = process.env.CHENNAI_GPU === "hardware";
if (!["auto", "webgl"].includes(backend)) throw new Error("Use auto or webgl for the renderer.");

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  headless: process.env.CHENNAI_HEADED !== "1",
  args: hardware
    ? ["--enable-unsafe-webgpu", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"]
    : ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const url = new URL("/play", baseURL);
  url.searchParams.set("diagnostics", "1");
  if (process.env.CHENNAI_PROFILE === "fixture") url.searchParams.set("fixture", "1");
  if (process.env.CHENNAI_QUALITY) url.searchParams.set("quality", process.env.CHENNAI_QUALITY);
  if (backend === "webgl") url.searchParams.set("renderer", "webgl");
  await page.addInitScript(() => {
    window.longTasks = [];
    new PerformanceObserver(list => {
      for(const e of list.getEntries()) window.longTasks.push(e.duration);
    }).observe({type:"longtask"});
  });
  // Keep runs repeatable and off the third-party speed feed.
  await page.route(route => route.hostname !== "127.0.0.1", route => route.abort());
  await page.goto(url.href);
  await page.getByRole("button",{name:"Start driving"}).waitFor();
  const readyMs = Math.round(await page.evaluate(()=>performance.now()));
  await page.getByRole("button", { name: "Start driving" }).click({ timeout: 45_000 });
  const device = await page.evaluate(async () => {
    const renderer = window.chennaiDriveDiagnostics().backend;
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
      // The city uses the lane-following pilot over a continuous route. The fixture drives straight laps.
      if (window.chennaiDriveDiagnostics().city) { if (!window.piloted) { window.piloted = true; window.chennaiDrivePilot(true); } return; }
      dispatch("KeyR");
      dispatch("KeyW");
    }
    startRoute();
    await new Promise((resolve) => setTimeout(resolve, 8_000));
    startRoute();

    return new Promise((resolve, reject) => {
      const intervals = [], cpu = [];
      window.longTasks.length=0;
      const heapStart=performance.memory?.usedJSHeapSize;
      const start = performance.now();
      let lastTime = 0;
      let lastFrame = -1;
      let loops = 0;
      let distance = 0, still = 0, last, jitter = 0;
      const startDistance = window.chennaiDriveDiagnostics().distance;
      let peakTiles = 0;
      let peakDrawCalls = 0;
      function sample(now) {
        const frame = window.chennaiDriveDiagnostics();
        if (frame.mode !== "driving") {
          reject(new Error(`Drive stopped during profiling (${frame.mode})`));
          return;
        }
        if (frame.frames !== lastFrame) {
          if (lastTime > 0) intervals.push(now - lastTime);
          // Camera steadiness: worst change in frame displacement, normalised to 60 Hz.
          if (last && now > last.now) {
            const k = 16.667 / (now - last.now), v = frame.camera?.map((c, i) => (c - last.camera[i]) * k);
            if (last.v && v) jitter = Math.max(jitter, Math.hypot(...v.map((c, i) => c - last.v[i])));
            last = { now, camera: frame.camera, v };
          } else last = { now, camera: frame.camera };
          if (Math.abs(frame.speed) < 0.3) still++;
          if(frame.cpuMs!=null) cpu.push(frame.cpuMs);
          lastFrame = frame.frames;
          lastTime = now;
        }
        peakTiles = Math.max(peakTiles,frame.tiles ?? 0);
        peakDrawCalls = Math.max(peakDrawCalls,frame.drawCalls);
        if (!frame.city && frame.z < -180) {
          distance += frame.distance;
          loops++;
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
        const tail = intervals.slice(-Math.ceil(intervals.length/100));
        resolve({
          preset:frame.quality, durationMs,
          averageFps:1000*intervals.length/intervals.reduce((a,b)=>a+b,0),
          low1Fps:1000*tail.length/tail.reduce((a,b)=>a+b,0),
          medianMs:percentile(0.5),
          longTasks:window.longTasks.length,
          cpuMeanMs:cpu.length?cpu.reduce((a,b)=>a+b,0)/cpu.length:null,
          heapMB:[heapStart,performance.memory?.usedJSHeapSize].map(v=>Math.round(v/1048576)),
          collisions:frame.collisions,
          backend: frame.backend,
          framebuffer: `${frame.width}×${frame.height}`,
          samples: intervals.length,
          laps: loops,
          cameraJerkM: Number(jitter.toFixed(3)), stillFraction: Number((still / intervals.length).toFixed(2)),
          distanceM: Math.round(distance + frame.distance - startDistance),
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

  console.log(JSON.stringify({ browser: browser.version(), readyMs, device, ...result }, null, 2));
} finally {
  await browser.close();
}
