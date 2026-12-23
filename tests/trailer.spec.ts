import { expect, test } from "@playwright/test";

test("plays the trailer from the garage and returns to it", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => { if (request.url().includes("/media/trailer")) requests.push(new URL(request.url()).pathname); });
  await page.goto("/play?fixture=1&renderer=webgl");
  const open = page.getByRole("button", { name: "Watch trailer" }), dialog = page.getByRole("dialog", { name: "Chennai Drive trailer" });
  await expect(open).toBeVisible({ timeout: 30_000 });
  expect(requests).toEqual([]);
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("video")).toHaveAttribute("src", "/media/trailer.mp4");
  await expect.poll(() => dialog.locator("video").evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0.3);
  // React's development double mount delivers a late "close" event to a dialog that is open again. It must stay open.
  await dialog.evaluate(element => element.dispatchEvent(new Event("close")));
  await page.waitForTimeout(200);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await open.click();
  await expect(dialog.locator("video")).toHaveAttribute("src", "/media/trailer-vertical.mp4");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start driving" })).toBeEnabled({ timeout: 30_000 });
});
