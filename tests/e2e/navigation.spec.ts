import { expect, test } from "@playwright/test";
import { experienceItems, projects, siteMeta } from "../../src/data/siteContent";
import { allRoutes, SITE_ORIGIN } from "../../src/lib/routeMeta";
import { externalLinks } from "../../src/site/util";

const routes = allRoutes();

test("every public route uses Embroidery, hydrates, and keeps its canonical metadata", async ({ page, request }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|react|mismatch/i.test(message.text())) errors.push(message.text());
  });
  const destinations = new Set<string>();
  for (const route of routes) {
    const response = await page.goto(route.path);
    expect(response?.status(), route.path).toBe(200);
    await expect(page).toHaveTitle(route.title);
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveCount(1);
    const root = page.locator("#root > div");
    await expect(root).toHaveCSS("color", "rgb(59, 43, 31)");
    await expect(root).toHaveCSS("color-scheme", "light");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE_ORIGIN}${route.path}`);
    const html = await response!.text();
    expect(html).toContain(`<title>${route.title}</title>`);
    for (const href of await page.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")!))) {
      if (href.startsWith("/")) destinations.add(href.split("#")[0]);
      if (href.startsWith("#")) await expect(page.locator(href)).toHaveCount(1);
    }
    const project = projects.find((p) => route.path === `/projects/${p.slug}`);
    if (project) {
      for (const link of externalLinks(project)) {
        await expect(page.getByRole("link", { name: link.label, exact: true })).toHaveAttribute("href", link.href);
      }
      await expect(page.getByRole("link", { name: "Project page", exact: true })).toHaveCount(0);
    }
  }
  for (const destination of destinations) expect((await request.get(destination)).status(), destination).toBe(200);
  expect(errors).toEqual([]);
});

test("mobile navigation completes the home, resume, now, index and project round trip", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Contact" }).getByRole("link", { name: "Resume", exact: true }).click();
  await expect(page).toHaveTitle("Resume | Ala Arab");
  const nav = page.getByRole("navigation", { name: "Site", exact: true });
  await expect(nav.getByRole("link", { name: "Resume" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Now", exact: true }).click();
  await expect(page).toHaveTitle("Now | Ala Arab");
  await nav.getByRole("link", { name: "All work" }).click();
  await expect(page).toHaveTitle("Projects | Ala Arab");
  await page.getByRole("link", { name: "Phren", exact: true }).click();
  await expect(page).toHaveTitle("Phren | Ala Arab");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE_ORIGIN}/og/phren.png`);
  await nav.getByRole("link", { name: "All work" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE_ORIGIN}/og.png`);
  await nav.getByRole("link", { name: "Ala Arab" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle(routes[0].title);
  await page.goBack();
  await expect(page).toHaveTitle("Projects | Ala Arab");
});

for (const width of [320, 390]) {
  test(`all routes fit ${width}px, including actual navigation and link bounds`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 844 });
    for (const path of [...routes.map((r) => r.path), "/missing-page", "/projects/missing-project"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("#root > div")).toHaveCSS("color-scheme", "light");
      const overflow = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const clipped = [...document.querySelectorAll("main a, nav a, footer a, h1, h2:not([class*=srOnly]), h3, img")]
          .filter((element) => {
            const bounds = element.getBoundingClientRect();
            return bounds.width > 0 && (bounds.left < -1 || bounds.right > width + 1);
          }).map((element) => element.textContent?.trim() || element.getAttribute("src"));
        return { document: document.documentElement.scrollWidth - width, clipped };
      });
      expect(overflow, path).toEqual({ document: 0, clipped: [] });
      for (const link of await page.locator("nav a").all()) {
        const box = await link.boundingBox();
        expect(box?.height, `${path}: ${await link.textContent()}`).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

test("standalone text links on /blog and /now have a 44px tap target at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [["/blog", "Subscribe to the feed"], ["/now", "nownownow.com"]]) {
    await page.goto(path);
    const box = await page.getByRole("link", { name, exact: true }).boundingBox();
    expect(box?.height, `${path}: ${name}`).toBeGreaterThanOrEqual(44);
  }
});

test("returning to the blog after client-side navigation refetches its data", async ({ page }) => {
  await page.goto("/blog");
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
  await page.getByRole("contentinfo").getByRole("link", { name: "Resume", exact: true }).click();
  await expect(page).toHaveTitle("Resume | Ala Arab");

  const [blogRequest] = await Promise.all([
    page.waitForRequest("**/api/blog/page?path=%2Fblog"),
    page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Blog", exact: true }).click(),
  ]);
  expect(blogRequest.method()).toBe("GET");
  await expect(page).toHaveTitle("Blog | Ala Arab");
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});

test("the blog index recovers from a network failure when retried", async ({ page }) => {
  await page.goto("/resume");
  const blogApi = "**/api/blog/page*";
  await page.route(blogApi, (route) => route.abort());
  await page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Blog", exact: true }).click();
  const error = page.getByRole("alert");
  await expect(error).toHaveText("Couldn't load this page.");
  await expect(page.getByRole("heading", { name: "Nothing here.", exact: true })).toHaveCount(0);

  await page.unroute(blogApi);
  await page.getByRole("button", { name: "Try again" }).click();
  const content = page.getByRole("main").getByRole("list").or(page.getByText("Nothing published yet.", { exact: true }));
  await expect(content).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("aliases redirect to canonical routes and all unknown pages share the Embroidery 404", async ({ page, request }) => {
  for (const path of ["/", "/projects", "/resume", "/now", "/projects/phren"]) {
    const aliases = path === "/" ? ["/index.html"] : [`${path}/`, `${path}/index.html`];
    for (const alias of aliases) {
      const response = await request.get(`${alias}?from=legacy`, { maxRedirects: 0 });
      expect(response.status(), alias).toBe(308);
      expect(response.headers().location).toBe(`${path}?from=legacy`);
      const resolved = await request.get(alias);
      expect(resolved.status()).toBe(200);
    }
  }
  // Blog pages come from the database, so they only ever had the slash alias.
  for (const path of ["/blog", "/blog/some-post"]) {
    const response = await request.get(`${path}/?from=legacy`, { maxRedirects: 0 });
    expect(response.status(), path).toBe(308);
    expect(response.headers().location).toBe(`${path}?from=legacy`);
  }
  for (const path of ["/not-a-page", "/projects/not-a-project", "/lab/embroidery", "/removed/index.html"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "Nothing here.", exact: true })).toBeVisible();
    await expect(page).toHaveTitle("Not found | Ala Arab");
    await expect(page.locator("#root > div")).toHaveCSS("color-scheme", "light");
  }
  await page.goto("/");
  await page.evaluate(() => {
    history.pushState({}, "", "/projects/not-a-project");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { name: "Nothing here.", exact: true })).toBeVisible();
});

test("following a link opens the new page at its top, with focus on its heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects/phren");
  const next = page.getByRole("navigation", { name: "More work" }).getByRole("link", { name: "Next" });
  await next.focus();
  const from = await page.evaluate(() => scrollY);
  expect(from).toBeGreaterThan(0);

  // Record every frame: a smooth scroll would pass through the middle of the page.
  await page.evaluate(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    const start = location.pathname;
    const frame = () => {
      if (location.pathname !== start) seen.push(scrollY);
      if (seen.length < 20) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).not.toHaveText("Phren");
  await expect(heading).toBeFocused();
  await page.waitForFunction(() => (window as unknown as { seen: number[] }).seen.length >= 20);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.filter((y) => y > 0 && y < from)).toEqual([]);
  expect(seen.at(-1)).toBe(0);

  // Back returns to where the reader was.
  await page.goBack();
  await expect(heading).toHaveText("Phren");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(from);
});

test("section links on the home page jump, and going back returns to the same spot", async ({ page }) => {
  await page.goto("/");
  const jumps = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
  await expect(jumps).toHaveText(["Experience", "Education", "Active projects", "Things I've made"]);
  for (const link of await jumps.all()) {
    await link.click();
    const heading = page.getByRole("heading", { level: 2, name: (await link.textContent())!, exact: true });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  }

  // Part-way down a section, not at its top.
  await page.locator("#work").getByRole("link", { name: "Basis", exact: true }).scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => scrollY);
  await page.locator("#work").getByRole("link", { name: "Basis", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Basis" })).toBeVisible();
  await page.goBack();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(left);
});

test("the skip link can be read when it takes focus", async ({ page }) => {
  for (const path of ["/", "/projects", "/projects/mina"]) {
    await page.goto(path);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toHaveCSS("background-color", "rgb(138, 50, 34)");
    await expect(skip).toHaveCSS("color", "rgb(233, 225, 207)");
  }
});

test("the resume leads with the current job and prints on two pages", async ({ page }) => {
  await page.goto("/resume");
  const current = experienceItems[0];
  expect(current.years).toContain("present");
  const summary = page.locator("section").filter({ has: page.getByRole("heading", { name: "Summary", exact: true }) });
  await expect(summary).toContainText(`${current.role} at ${current.company}`);
  await expect(page.getByRole("link", { name: "All projects", exact: true })).toHaveAttribute("href", "/projects");
  for (const format of ["Letter", "A4"]) {
    const pdf = (await page.pdf({ format })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page\b/g), format).toHaveLength(2);
  }
});

test("resume still prints its content with navigation and controls hidden", async ({ page }) => {
  await page.goto("/resume");
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Site", exact: true })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Experience", exact: true })).toBeVisible();
  await expect(page.locator("#root > div")).toHaveCSS("background-color", "rgb(255, 255, 255)");

  // A saved or printed copy has to say how to reach him, in words.
  for (const text of [siteMeta.location, siteMeta.email, "linkedin.com/in/ala-arab-a995b155", "alaarab.com"]) {
    await expect(page.locator("main header").getByText(text, { exact: true })).toBeVisible();
  }
});
