import { defineConfig } from "@playwright/test";

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.ts",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    viewport: { width: 1280, height: 800 },
    screenshot: "only-on-failure",
    headless: process.env.CHENNAI_HEADED !== "1",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: process.env.CHENNAI_GPU === "hardware"
        ? ["--enable-unsafe-webgpu", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan"]
        : ["--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: `sirv out --host 127.0.0.1 --port ${port}`,
    url: baseURL,
  },
});
