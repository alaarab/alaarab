import { expect, type Page, test } from "@playwright/test";

const walkthrough = (page: Page) => page.getByRole("figure", { name: /^A walkthrough of/ });

test("a project's thumbnail opens the project, without a second link for the keyboard", async ({ page }) => {
  for (const path of ["/", "/projects"]) {
    await page.goto(path);
    const thumbs = page.locator('main a[aria-hidden="true"]');
    await expect(thumbs).toHaveCount(5);
    for (const thumb of await thumbs.all()) await expect(thumb).toHaveAttribute("tabindex", "-1");
    await page.locator('main a[href="/projects/mina"] img').click();
    await expect(page).toHaveURL(/\/projects\/mina$/);
  }
});

test("choosing a caption shows its step, pauses there, and never leaves the mat empty", async ({ page }) => {
  await page.goto("/projects/phren");
  const figure = walkthrough(page);
  await figure.scrollIntoViewIfNeeded();
  const captions = figure.getByRole("list").getByRole("button");
  await expect(captions).toHaveCount(3);
  await expect(captions.nth(0)).toHaveAttribute("aria-current", "step");

  // On every frame of the change, some step is fully there.
  await figure.evaluate((el) => {
    const w = window as unknown as { frames: boolean[] };
    w.frames = [];
    const layers = [...el.querySelectorAll("img")].map((img) => img.closest("button")!.parentElement!.parentElement!);
    const frame = () => {
      w.frames.push(layers.some((l) => getComputedStyle(l).opacity === "1" && getComputedStyle(l).visibility === "visible"));
      if (w.frames.length < 60) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await captions.nth(1).click();
  await expect(captions.nth(1)).toHaveAttribute("aria-current", "step");
  await expect(captions.nth(0)).not.toHaveAttribute("aria-current");
  await expect(figure.getByRole("button", { name: /Tasks tab/ })).toBeVisible();
  await expect(figure.getByRole("button", { name: "Play the walkthrough" })).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { frames: boolean[] }).frames.length >= 60);
  expect(await page.evaluate(() => (window as unknown as { frames: boolean[] }).frames.filter((ok) => !ok).length)).toBe(0);
});

test("the walkthrough moves on by itself until it is paused", async ({ page }) => {
  await page.clock.install();
  await page.goto("/projects/atlas");
  const figure = walkthrough(page);
  await figure.scrollIntoViewIfNeeded();
  const current = figure.locator('[aria-current="step"]');
  await expect(current).toContainText("1.");
  await page.waitForTimeout(300); // let it notice that it is in view
  await page.clock.runFor(5000);
  await expect(current).toContainText("2.");
  await figure.getByRole("button", { name: "Pause the walkthrough" }).click();
  await page.clock.runFor(20_000);
  await expect(current).toContainText("2.");
});

test("with reduced motion every step is shown with its caption", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/projects/mina");
  const figure = walkthrough(page);
  for (const text of ["Log a feed", "Every day on a calendar", "Trends over the last week"]) {
    await expect(figure.locator("p").filter({ hasText: text })).toBeVisible();
  }
  await expect(figure.getByRole("button", { name: /Enlarge$/ })).toHaveCount(3);
  await expect(figure.getByRole("list")).toBeHidden();
});

test("a desktop screenshot opens at its actual size on a phone, and closes back to where it was", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects/phren");
  const shot = page.getByRole("main").getByRole("button", { name: /Enlarge$/ }).first();
  expect((await shot.boundingBox())!.width).toBeLessThan(390);
  await shot.click();

  const full = page.getByRole("dialog", { name: /The 3D web viewer/ });
  await expect(full.getByRole("button", { name: "Close" })).toBeFocused();
  expect((await full.getByRole("img").boundingBox())!.width).toBe(1400);
  const pane = full.getByRole("group", { name: "Full-size screenshot" });
  expect(await pane.evaluate((el) => (el.scrollTo(500, 0), el.scrollLeft))).toBe(500);

  await page.keyboard.press("Escape");
  await expect(full).toHaveCount(0);
  await expect(shot).toBeFocused();
});

test("pages load nothing from other hosts and are set in Alegreya", async ({ page, baseURL }) => {
  const foreign: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith("data:")) foreign.push(request.url());
  });
  for (const path of ["/", "/projects/phren", "/blog", "/write"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family.replace(/"/g, "")} ${f.style}`));
    expect(loaded, path).toContain("Alegreya normal");
    if (path !== "/") expect(loaded, path).toContain("Alegreya SC normal");
  }
  expect(foreign).toEqual([]);
});
