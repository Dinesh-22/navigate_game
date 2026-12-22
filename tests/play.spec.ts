import { expect, test, type Page } from "@playwright/test";

async function driveForward(page: Page) {
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(() => (window.chennaiDriveDiagnostics?.().distance ?? 0) >= 6);
  } finally {
    await page.keyboard.up("w");
  }
}

test("drives both vehicles, steers, pauses and restarts on WebGL 2", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/play?fixture=1&renderer=webgl&diagnostics=1");
  await expect(page.getByLabel("Renderer WebGL 2")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: testInfo.outputPath("garage-webgl.png") });
  await page.getByRole("button", { name: "Start driving" }).click();
  await expect(page.getByLabel("Speed")).toHaveText("00");

  await driveForward(page);
  await expect(page.getByLabel("Speed")).not.toHaveText("00");
  await page.keyboard.down("a");
  try {
    await page.waitForFunction(() => (window.chennaiDriveDiagnostics?.().heading ?? 0) > 0.15);
  } finally {
    await page.keyboard.up("a");
  }
  await page.keyboard.down("Space");
  try {
    await expect(page.getByLabel("Speed")).toHaveText("00", { timeout: 12_000 });
  } finally {
    await page.keyboard.up("Space");
  }
  await page.keyboard.press("r");
  expect(await page.evaluate(() => window.chennaiDriveDiagnostics?.().distance)).toBe(0);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByLabel("Speed")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Restart drive" }).click();
  expect(await page.evaluate(() => window.chennaiDriveDiagnostics?.().distance)).toBe(0);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Choose vehicle" }).click();
  await page.getByText("Superbike", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /Superbike/ })).toBeChecked();
  await page.getByRole("button", { name: "Start driving" }).click();
  await driveForward(page);
  expect(await page.evaluate(() => window.chennaiDriveDiagnostics?.().kind)).toBe("motorcycle");
  await page.screenshot({ path: testInfo.outputPath("motorcycle-webgl.png") });
  expect(errors).toEqual([]);
});

test("initializes the automatic renderer and reopens the game route", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/play?fixture=1&diagnostics=1");
  await expect(page.getByRole("button", { name: "Start driving" })).toBeEnabled({ timeout: 30_000 });
  const { backend } = await page.evaluate(() => window.chennaiDriveDiagnostics!());
  expect(["WebGPU", "WebGL 2"]).toContain(backend);
  if (process.env.REQUIRE_WEBGPU === "1") expect(backend).toBe("WebGPU");
  await page.getByRole("button", { name: "Start driving" }).click();
  await driveForward(page);
  await page.screenshot({ path: testInfo.outputPath("car-auto.png") });
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  await page.reload();
  await expect(page.getByLabel("Renderer WebGL 2")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Start driving" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Chennai Drive." })).toBeVisible();
  expect(errors).toEqual([]);
});

test("offers recovery when the graphics context fails", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type === "webgl2" && !sessionStorage.getItem("allowWebGL")) return null;
      return Reflect.apply(original, this, [type, options]);
    } as typeof original;
  });
  await page.goto("/play?fixture=1&renderer=webgl");
  await expect(page.getByRole("alert").filter({ hasText: "WebGL 2 could not start" })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => sessionStorage.setItem("allowWebGL", "1"));
  await page.getByRole("button", { name: "Start with WebGL 2" }).click();
  await expect(page.getByRole("button", { name: "Start driving" })).toBeEnabled({ timeout: 30_000 });
});
