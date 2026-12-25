import { createHash } from "node:crypto";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { type AuthConfig, createAuth } from "../../server/auth";
import type { BlogDb } from "../../server/db";

/** Who may write: exactly one GitHub account, from this site's own pages. */

const ORIGIN = "https://alaarab.com";
const OWNER = "1730921";

/** The session half of the blog's store. The real one needs Bun's SQLite. */
function memoryDb() {
  const sessions = new Map<string, { githubId: string; login: string }>();
  const db = {
    addSession: (hash: string, githubId: string, login: string) => void sessions.set(hash, { githubId, login }),
    getSession: (hash: string) => sessions.get(hash) ?? null,
    dropSession: (hash: string) => void sessions.delete(hash),
  } as unknown as BlogDb;
  return { db, sessions };
}

function setup(config: Partial<AuthConfig> = {}) {
  const { db, sessions } = memoryDb();
  const auth = createAuth(db, { origin: ORIGIN, clientId: "id", clientSecret: "secret", adminGithubId: OWNER, testLogin: false, ...config });
  return { auth, sessions };
}

const req = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  new Request(`${ORIGIN}${path}`, { method, headers: { host: "alaarab.com", ...headers } });

/** The name=value part of the cookie a response sets. */
const cookieOf = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

test.describe("GitHub sign-in", () => {
  const realFetch = globalThis.fetch;
  let asked: string[] = [];
  test.afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** Stand in for GitHub, answering as the given user. */
  function github(user: { id: number; login: string } | null) {
    asked = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      asked.push(String(url));
      if (String(url).endsWith("/access_token")) return Response.json(user ? { access_token: "github-token" } : { error: "bad_verification_code" });
      return Response.json(user);
    }) as typeof fetch;
  }

  /** Go out to GitHub and come back with the state it was given. */
  async function roundTrip(auth: ReturnType<typeof setup>["auth"], next = "/write") {
    const out = auth.start(req(`/auth/github?next=${encodeURIComponent(next)}`));
    const state = new URL(out.headers.get("location")!).searchParams.get("state")!;
    return auth.callback(req(`/auth/github/callback?code=c&state=${state}`, { cookie: cookieOf(out, "__Host-alaarab_oauth") }));
  }

  test("lets the owner in, keeps only a hash of the session, and drops the GitHub token", async () => {
    const { auth, sessions } = setup();
    github({ id: Number(OWNER), login: "alaarab" });
    const res = await roundTrip(auth, "/write/a-post");
    expect(res.headers.get("location")).toBe("/write/a-post");

    const header = res.headers.getSetCookie().find((c) => c.startsWith("__Host-alaarab_session="))!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) expect(header).toContain(part);
    const session = cookieOf(res, "__Host-alaarab_session");
    const token = session.split("=")[1];
    expect([...sessions.keys()]).toEqual([createHash("sha256").update(token).digest("hex")]);
    expect(JSON.stringify([...sessions, ...res.headers])).not.toContain("github-token");

    expect(auth.author(req("/write", { cookie: session }))?.login).toBe("alaarab");
    expect(auth.author(req("/write", { cookie: `${session}x` }))).toBeNull();
    expect(auth.author(req("/write"))).toBeNull();
  });

  test("turns away every other account, even one with the owner's username", async () => {
    const { auth, sessions } = setup();
    github({ id: 42, login: "alaarab" });
    const res = await roundTrip(auth);
    expect(res.headers.get("location")).toBe("/write?error=denied");
    expect(cookieOf(res, "__Host-alaarab_session")).toBe("");
    expect(sessions.size).toBe(0);
  });

  test("refuses a callback this browser didn't start, without asking GitHub", async () => {
    const { auth, sessions } = setup();
    github({ id: Number(OWNER), login: "alaarab" });
    const out = auth.start(req("/auth/github"));
    const cookie = cookieOf(out, "__Host-alaarab_oauth");
    const state = new URL(out.headers.get("location")!).searchParams.get("state")!;
    const other = `${state.startsWith("A") ? "B" : "A"}${state.slice(1)}`;
    for (const [query, headers] of [
      [`code=c&state=${state}`, {}],
      [`code=c&state=${other}`, { cookie }],
      ["code=c", { cookie }],
      [`state=${state}`, { cookie }],
      ["code=c&state=", { cookie: "__Host-alaarab_oauth=" }],
    ] as [string, Record<string, string>][]) {
      const res = await auth.callback(req(`/auth/github/callback?${query}`, headers));
      expect(res.headers.get("location"), query).toBe("/write?error=state");
    }
    expect(asked).toEqual([]);
    expect(sessions.size).toBe(0);
  });

  test("a failed exchange with GitHub signs nobody in", async () => {
    const { auth, sessions } = setup();
    github(null);
    expect((await roundTrip(auth)).headers.get("location")).toBe("/write?error=github");
    expect(sessions.size).toBe(0);
  });

  test("only ever returns to the editor", async () => {
    const { auth } = setup();
    github({ id: Number(OWNER), login: "alaarab" });
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/write/../blog", "/write/a?b=//evil.example", "/blog"]) {
      expect((await roundTrip(auth, next)).headers.get("location"), next).toBe("/write");
    }
  });

  test("a session stops working when its account is no longer the owner's", () => {
    const { auth, sessions } = setup();
    const hash = createHash("sha256").update("token").digest("hex");
    sessions.set(hash, { githubId: "42", login: "someone" });
    expect(auth.author(req("/write", { cookie: "__Host-alaarab_session=token" }))).toBeNull();
    // The test-only account is nobody on a server without the test sign-in.
    sessions.set(hash, { githubId: "test", login: "test-author" });
    expect(auth.author(req("/write", { cookie: "__Host-alaarab_session=token" }))).toBeNull();
  });
});

test("only this site's own pages count as the same origin", () => {
  const { auth } = setup();
  expect(auth.sameOrigin(req("/", { origin: ORIGIN }))).toBe(true);
  for (const origin of ["https://evil.example", "https://alaarab.com.evil.example", "https://blog.alaarab.com", "null", ""]) {
    expect(auth.sameOrigin(req("/", { origin })), origin).toBe(false);
  }
  expect(auth.sameOrigin(req("/"))).toBe(false);
});

test("another site can't sign the author out", () => {
  const { auth, sessions } = setup();
  const hash = createHash("sha256").update("token").digest("hex");
  sessions.set(hash, { githubId: OWNER, login: "alaarab" });
  const cookie = "__Host-alaarab_session=token";
  expect(auth.logout(req("/auth/logout", { cookie, origin: "https://evil.example" }, "POST")).status).toBe(403);
  expect(sessions.size).toBe(1);
  expect(auth.logout(req("/auth/logout", { cookie, origin: ORIGIN }, "POST")).status).toBe(204);
  expect(sessions.size).toBe(0);
});

test("the test sign-in answers only when it's on, and only on this machine", () => {
  const local = { host: "localhost:3210", origin: "http://localhost:3210" };
  const post = (auth: ReturnType<typeof setup>["auth"], headers: Record<string, string>) =>
    auth.testLogin(req("/auth/test-login", headers, "POST")).status;
  expect(post(setup().auth, local)).toBe(404);
  const { auth } = setup({ testLogin: true });
  expect(post(auth, local)).toBe(302);
  expect(post(auth, { host: "alaarab.com", origin: ORIGIN })).toBe(404);
  expect(post(auth, { host: "localhost.evil.example", origin: "http://localhost.evil.example" })).toBe(404);
  expect(post(auth, { ...local, origin: "https://evil.example" })).toBe(404);
});

test.describe("the author's API on the running server", () => {
  const origin = "http://localhost:3210";
  const post = (over: object = {}) => ({
    title: "Guarded",
    slug: `guarded-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    summary: "A post.",
    date: "2026-01-02",
    source: "Hello.",
    draft: true,
    ...over,
  });
  const signIn = async (request: APIRequestContext) => {
    const res = await request.post("/auth/test-login", { headers: { origin }, maxRedirects: 0 });
    expect(res.status()).toBe(302);
  };

  test("refuses every method without a session, or with a made-up one", async ({ request }) => {
    for (const headers of [{ origin }, { origin, cookie: "alaarab_session=made-up" }] as Record<string, string>[]) {
      for (const [method, path] of [
        ["GET", "/api/admin/posts"],
        ["POST", "/api/admin/posts"],
        ["GET", "/api/admin/posts/any"],
        ["PUT", "/api/admin/posts/any"],
        ["DELETE", "/api/admin/posts/any"],
      ]) {
        const res = await request.fetch(path, { method, headers, data: method === "GET" ? undefined : post() });
        expect(res.status(), `${method} ${path}`).toBe(401);
      }
    }
  });

  test("a signed-in author's writes still have to come from this site", async ({ request }) => {
    await signIn(request);
    const data = post();
    for (const headers of [{ origin: "https://evil.example" }, {}] as Record<string, string>[]) {
      expect((await request.post("/api/admin/posts", { headers, data })).status()).toBe(403);
    }
    expect((await request.post("/api/admin/posts", { headers: { origin }, data })).status()).toBe(201);
    for (const headers of [{ origin: "https://evil.example" }, {}] as Record<string, string>[]) {
      expect((await request.delete(`/api/admin/posts/${data.slug}`, { headers })).status()).toBe(403);
    }
    // Still there, and still a draft nobody else can read.
    expect((await request.get(`/api/admin/posts/${data.slug}`)).status()).toBe(200);
    expect((await request.get(`/api/blog/page?path=/blog/${data.slug}`)).status()).toBe(404);
    expect((await request.delete(`/api/admin/posts/${data.slug}`, { headers: { origin } })).status()).toBe(204);
  });

  test("says which field is wrong and saves nothing", async ({ request }) => {
    await signIn(request);
    for (const [field, over] of [
      ["title", { title: " " }],
      ["slug", { slug: "../etc" }],
      ["slug", { slug: "Two Words" }],
      ["summary", { summary: "" }],
      ["date", { date: "2026-02-30" }],
      ["updated", { updated: "2025-12-31" }],
      ["projects", { projects: ["not-a-project"] }],
      ["tags", { tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }],
      ["source", { draft: false, source: "  " }],
    ] as [string, object][]) {
      const data = post({ title: "Invalid", ...over });
      const res = await request.post("/api/admin/posts", { headers: { origin }, data });
      expect(res.status(), field).toBe(400);
      expect((await res.json()).field).toBe(field);
    }
    const saved = (await (await request.get("/api/admin/posts")).json()) as { title: string }[];
    expect(saved.filter((p) => p.title === "Invalid" || !p.title.trim())).toEqual([]);
  });

  test("a post can't carry script into the page", async ({ page }) => {
    await page.goto("/write");
    await signIn(page.request);
    const data = post({
      title: "Guarded </title><script>window.pwned = 1</script>",
      summary: "\"><img src=x onerror=\"window.pwned = 1\">",
      source: "[tap](javascript:window.pwned=1) and </script><script>window.pwned = 1</script>",
      draft: false,
    });
    expect((await page.request.post("/api/admin/posts", { headers: { origin }, data })).status()).toBe(201);
    await page.goto(`/blog/${data.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(data.title);
    await expect(page.locator("article, main").getByText("tap and").first()).toBeVisible();
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as { pwned?: number }).pwned)).toBeUndefined();
    expect((await page.request.delete(`/api/admin/posts/${data.slug}`, { headers: { origin } })).status()).toBe(204);
  });
});
