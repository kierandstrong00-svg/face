import { expect, test } from "@playwright/test";

/**
 * The synthetic camera shows a rolling test pattern with no face, so the app
 * must boot, start the pipeline and shield — the exact privacy behaviour.
 */
test("boots, starts the camera pipeline and shields when no face is present", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // Resource probes (optional vendored assets, favicon) are expected to 404
    // when a fallback exists; anything else is a real error.
    if (/Failed to load resource|favicon/i.test(message.text())) return;
    errors.push(`console: ${message.text()}`);
  });

  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.StreamMask), null, { timeout: 90_000 });

  await page.click("#btnStart");
  await expect(page.locator("#statusBadge")).toHaveText(/SAFE|SCANNING|LOOKING|FACE LOST|PANIC/i, {
    timeout: 90_000,
  });

  // The canvas must actually be painted, not left blank.
  const litPixels = await page.evaluate(() => {
    const canvas = document.getElementById("outCanvas");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    for (let i = 0; i < data.length; i += 4 * 499) {
      if (data[i] + data[i + 1] + data[i + 2] > 30) lit++;
    }
    return lit;
  });
  expect(litPixels).toBeGreaterThan(0);

  // Core controls remain functional.
  await page.click("#btnMode");
  await expect(page.locator("#btnMode")).toHaveText("Mode: AR Mask");
  await page.click("#btnPanic");
  await expect(page.locator("#statusBadge")).toHaveText(/PANIC/i);

  await page.click("#btnStart"); // stop
  await expect(page.locator("#statusBadge")).toHaveText(/STOPPED/i);

  expect(errors).toEqual([]);
});
