import { type Page, expect, test } from "@playwright/test";

/** The editor never loses writing the server doesn't have yet. */

const signIn = async (page: Page) => {
  await page.goto("/write");
  await page.evaluate(() => fetch("/auth/test-login", { method: "POST" }));
};
const post = (page: Page) => page.getByLabel("Post", { exact: true });
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("alaarab:unsaved:")));

/** A saved draft to edit, with a slug no other test uses. */
async function draft(page: Page, name: string) {
  const slug = `editor-${name}-${Date.now()}`;
  const res = await page.request.post("/api/admin/posts", {
    headers: { origin: "http://localhost:3210" },
    data: { title: name, slug, summary: "A draft.", date: "2026-01-02", source: "As saved.", draft: true },
  });
  expect(res.status()).toBe(201);
  return slug;
}

test("a new post survives following a link and reloading, until it's discarded", async ({ page }) => {
  await signIn(page);
  await page.goto("/write/new");
  await page.getByLabel("Title").fill("Not saved");
  await page.getByLabel("Tags").fill("one, two");
  await post(page).fill("Words that exist nowhere else.");

  await page.getByRole("link", { name: "Posts", exact: true }).click();
  await expect(page.getByText("You started a new post that isn't saved yet.")).toBeVisible();
  await page.getByRole("link", { name: "New post" }).click();
  await expect(page.getByRole("status")).toContainText("Restored your unsaved changes");
  await expect(post(page)).toHaveValue("Words that exist nowhere else.");

  page.once("dialog", (d) => d.accept());
  await page.reload();
  await expect(page.getByLabel("Title")).toHaveValue("Not saved");
  await expect(page.getByLabel("Slug")).toHaveValue("not-saved");
  await expect(page.getByLabel("Tags")).toHaveValue("one, two");
  await expect(post(page)).toHaveValue("Words that exist nowhere else.");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Discard them" }).click();
  await expect(post(page)).toHaveValue("");
  await expect(page.getByLabel("Title")).toHaveValue("");
  expect(await kept(page)).toEqual([]);
});

test("changes to a saved post survive a sign-in that expired, and saving clears the kept copy", async ({ page }) => {
  await signIn(page);
  const slug = await draft(page, "expired");
  await page.goto(`/write/${slug}`);
  await post(page).fill("Edited after the sign-in ran out.");
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("alert")).toContainText("Your sign-in has expired. What you wrote is kept in this browser.");
  const again = page.getByRole("link", { name: "Sign in again to save it" });
  await expect(again).toHaveAttribute("href", `/auth/github?next=${encodeURIComponent(`/write/${slug}`)}`);
  // No "leave site?" warning on the way to signing in. This server has no GitHub set up.
  await again.click();
  await expect(page).toHaveURL(/\/write\?error=config$/);

  await signIn(page);
  await page.goto("/write");
  await expect(page.getByRole("listitem").filter({ hasText: "expired" })).toContainText("Unsaved changes");
  await page.goto(`/write/${slug}`);
  await expect(page.getByRole("status")).toContainText("Restored your unsaved changes");
  await expect(post(page)).toHaveValue("Edited after the sign-in ran out.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  expect(await kept(page)).toEqual([]);
  expect((await (await page.request.get(`/api/admin/posts/${slug}`)).json()).source).toBe("Edited after the sign-in ran out.");

  await page.reload();
  await expect(post(page)).toHaveValue("Edited after the sign-in ran out.");
  await expect(page.getByRole("button", { name: "Discard them" })).toHaveCount(0);
});

test("without browser storage the editor still works, and says what it can't keep", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await signIn(page);
  const slug = await draft(page, "no-storage");
  await page.goto(`/write/${slug}`);
  await post(page).fill("Only on this screen.");
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("alert")).toContainText("This browser can't keep what you wrote, so copy it first.");
  // Leaving still warns, even to sign in. Staying keeps the words.
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("link", { name: "Sign in again to save it" }).click();
  await expect(post(page)).toHaveValue("Only on this screen.");
  await page.context().addCookies(cookies);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
});

test("restoring says when the saved post has moved on, and discarding returns to it", async ({ page }) => {
  await signIn(page);
  const slug = await draft(page, "moved-on");
  await page.goto(`/write/${slug}`);
  await post(page).fill("Typed here.");
  await page.getByRole("link", { name: "Posts", exact: true }).click();
  const saved = await (await page.request.get(`/api/admin/posts/${slug}`)).json();
  await page.request.put(`/api/admin/posts/${slug}`, {
    headers: { origin: "http://localhost:3210" },
    data: { ...saved, source: "Saved from another computer." },
  });

  await page.getByRole("link", { name: "moved-on", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("The saved post has changed since then.");
  await expect(post(page)).toHaveValue("Typed here.");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Discard them" }).click();
  await expect(post(page)).toHaveValue("Saved from another computer.");
});

for (const isNew of [false, true]) {
  test(`words typed while ${isNew ? "a first" : "a"} save is on its way are kept`, async ({ page }) => {
    await signIn(page);
    const slug = isNew ? `editor-first-${Date.now()}` : await draft(page, "slow");
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/admin/posts**", async (route) => {
      if (route.request().method() !== "GET") await held;
      await route.continue();
    });

    await page.goto(isNew ? "/write/new" : `/write/${slug}`);
    if (isNew) {
      await page.getByLabel("Title").fill("First");
      await page.getByLabel("Slug").fill(slug);
      await page.getByLabel("Summary").fill("A draft.");
    }
    await post(page).fill("Sent.");
    await page.getByRole("button", { name: "Save draft" }).click();
    await post(page).fill("Sent. And typed since.");
    release();
    await expect(page.getByRole("status")).toContainText("What you typed since then isn't saved yet.");
    await expect(page).toHaveURL(new RegExp(`/write/${slug}$`));
    await expect(post(page)).toHaveValue("Sent. And typed since.");
    expect(await kept(page)).toEqual([`alaarab:unsaved:${slug}`]);

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("status")).not.toContainText("isn't saved yet");
    await expect(page.getByRole("status")).toContainText("Draft saved");
    expect(await kept(page)).toEqual([]);
    expect((await (await page.request.get(`/api/admin/posts/${slug}`)).json()).source).toBe("Sent. And typed since.");
  });
}
