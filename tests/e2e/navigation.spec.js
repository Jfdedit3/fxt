import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import { test, expect } from "@playwright/test";
import { unzipSync } from "fflate";

// Keep browser tests offline without simulating broken images on every page.
const fixtureImage = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#70e1f5"/></svg>';

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const type = request.resourceType();
    if (type === "image") {
      // The mosaic endpoint already uses deterministic server-side image fixtures.
      // Let the browser render the actual generated panel.
      if (url.origin === new URL(baseURL).origin && url.pathname.startsWith("/api/post-mosaic/")) return route.continue();
      return route.fulfill({ status: 200, contentType: "image/svg+xml", body: fixtureImage });
    }
    if (["media", "font"].includes(type) || url.hostname === "fonts.googleapis.com") return route.abort();
    return route.continue();
  });
});

test("HoldingNuts_3D profile survives false upstream 404s, deduplicates and paginates", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox").fill("https://x.com/HoldingNuts_3D");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.locator(".profileHandle")).toHaveText("@HoldingNuts_3D");
  await expect(page.locator(".feedPost")).toHaveCount(2);
  await expect(page.locator("video")).toHaveAttribute("src", /fixture\.mp4/);
  await page.getByRole("link", { name: "Load older posts" }).click();
  await expect(page.locator(".feedPost")).toHaveCount(1);
  await expect(page.locator(".feedText")).toContainText("An older post");
  await page.getByRole("link", { name: "Media", exact: true }).click();
  await expect(page.locator('.profileTabs a[aria-current="page"]')).toHaveText("Media");
  await expect(page.locator(".feedPost")).toHaveCount(2);
});

test("anonymous X links open a post and avatars return to the profile", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox").fill("https://x.com/i/web/status/2111273616495333805");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.locator(".postCard .authorProfileLink")).toContainText("HoldingNuts");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /HoldingNuts_3D\/status\/2111273616495333805$/);
  await page.locator(".postCard .avatarLink").click();
  await expect(page.locator(".profileHandle")).toHaveText("@HoldingNuts_3D");
});

test("public post links recover profiles when all profile and feed endpoints fail", async ({ page }) => {
  await page.goto("/ProfileFallback/status/42424242");
  await expect(page.locator(".postCard .avatarLink")).toHaveAttribute("href", "/ProfileFallback?user_id=987654321&post_id=42424242");
  await page.locator(".postCard .avatarLink").click();
  await expect(page.locator(".profileHandle")).toHaveText("@ProfileFallback");
  await expect(page.getByText("Profile recovered from public posts. Some account details may be missing.")).toBeVisible();
  await expect(page.getByText("Posts temporarily unavailable")).toBeVisible();
  await page.getByRole("link", { name: "Media", exact: true }).click();
  await expect(page.locator(".profileHandle")).toHaveText("@ProfileFallback");
  await expect(page).toHaveURL(/post_id=42424242/);
});

test("vxTwitter restores a public post after FxTwitter returns 404", async ({ page }) => {
  const response = await page.goto("/VxFallback/status/55555555");
  expect(response.status()).toBe(200);
  await expect(page.locator(".postText")).toHaveText("Recovered through vxTwitter");
  await expect(page.locator(".postCard .authorProfileLink")).toContainText("Vx fallback");
});

test("direct X photo and video aliases open the canonical post", async ({ page }) => {
  for (const suffix of ["/video/1?s=19", "/photo/2?s=20&t=tracking"]) {
    const response = await page.goto("/VxFallback/status/55555555" + suffix);
    expect(response.status()).toBe(200);
    await expect(page).toHaveURL(/\/VxFallback\/status\/55555555$/);
    await expect(page.locator(".postText")).toHaveText("Recovered through vxTwitter");
  }
  await page.goto("/i/web/status/2111273616495333805/video/1?s=19");
  await expect(page).toHaveURL(/\/i\/status\/2111273616495333805$/);
  await expect(page.locator(".postCard")).toBeVisible();
});

test("Discord gets post metadata directly from X media aliases", async ({ request }) => {
  const headers = { "User-Agent": "Discordbot/2.0" };
  for (const path of [
    "/VxFallback/status/55555555/photo/1?s=19",
    "/HoldingNuts_3D/status/2108712786863755502/video/1?s=19",
    "/i/web/status/2108712786863755502/video/1?s=19"
  ]) {
    const response = await request.get(path, { headers, maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('property="og:title"');
    if (path.includes("/video/")) expect(html).toContain('property="og:video"');
    else expect(html).toContain('property="og:image"');
  }
  const missing = await request.get("/HoldingNuts_3D/status/1/video/1?s=19", { headers, maxRedirects: 0 });
  expect(missing.status()).toBe(404);
});

test("a vxTwitter outage combined with FxTwitter 404 returns 503", async ({ page }) => {
  const response = await page.goto("/VxFallback/status/66666666");
  expect(response.status()).toBe(503);
  await expect(page.getByRole("heading", { name: "Temporarily unavailable" })).toBeVisible();
});

test("media fallback displays posts and keeps media pagination separate", async ({ page }) => {
  await page.goto("/MediaOnly");
  await expect(page.getByRole("heading", { name: "Showing media posts instead" })).toBeVisible();
  await expect(page.locator(".feedText")).toContainText("Media fallback fixture");
  await page.getByRole("link", { name: "Load older posts" }).click();
  await expect(page).toHaveURL(/tab=media/);
  await expect(page.locator(".feedText")).toContainText("Older media fixture");
});

test("missing posts and profiles have real 404 responses", async ({ page }) => {
  const post = await page.goto("/HoldingNuts_3D/status/1");
  expect(post.status()).toBe(404);
  const profile = await page.goto("/MissingUser");
  expect(profile.status()).toBe(404);
});

test("temporary upstream failures reach a friendly non-indexable 503 page", async ({ page }) => {
  const response = await page.goto("/TransientUser");
  expect(response.status()).toBe(503);
  await expect(page.getByRole("heading", { name: "Temporarily unavailable" })).toBeVisible();
  expect(response.headers()["x-robots-tag"]).toContain("noindex");
  const post = await page.goto("/HoldingNuts_3D/status/999999999999");
  expect(post.status()).toBe(503);
});


for (const example of [
  { path: "/GodoffuryN/status/2120247287821529191", urls: [1, 2, 3, 4].map(number => `https://video.twimg.com/amplify_video/gallery-${number}.mp4`) },
  { path: "/fever3D/status/1874143352154968122", urls: ["https://video.twimg.com/amplify_video/mixed.mp4", ...[1, 2, 3].map(number => `https://pbs.twimg.com/mixed-${number}.jpg?name=orig`)] }
]) test(`one normal post URL exposes all Discord media for ${example.path}`, async ({ request }) => {
  const response = await request.get(example.path, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" } });
  expect(response.status()).toBe(200);
  const html = await response.text();
  const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  expect(head).toBeTruthy();
  const text = head.match(/<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  expect(text).toBeTruthy();
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(3000);
  const payload = JSON.parse(text);
  expect(payload.component.type).toBe(17);
  const gallery = payload.component.components.find(component => component.type === 12);
  expect(gallery.items.map(item => item.media.url)).toEqual(example.urls);
  expect(head).not.toContain('property="og:video"');
  expect(head).not.toContain('name="twitter:card" content="player"');
  expect(response.headers()["cache-control"]).toContain("no-store");
  // The very same URL continues to serve the interactive site to people.
  const browser = await request.get(example.path, { headers: { "User-Agent": "Mozilla/5.0" } });
  expect(await browser.text()).toContain('class="postCard"');
});

test("single-video previews keep their fallback and missing component data is not cached", async ({ request }) => {
  const response = await request.get("/HoldingNuts_3D/status/2108712786863755502", { headers: { "User-Agent": "Discordbot/2.0" } });
  const html = await response.text();
  expect(html).not.toContain('id="discord:component-embed"');
  expect(html).toContain('property="og:video"');
  expect(html).toContain('name="twitter:card" content="player"');
  const missingPost = await request.get("/HoldingNuts_3D/status/1", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(missingPost.status()).toBe(404);
  const unavailablePost = await request.get("/TransientUser/status/999999999999", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(unavailablePost.status()).toBe(503);
  const absent = await request.get("/HoldingNuts_3D/status/1/discord.json");
  expect(absent.status()).toBe(404);
  expect(absent.headers()["cache-control"]).toBe("no-store");
  const transient = await request.get("/TransientUser/status/999999999999/discord.json");
  expect(transient.status()).toBe(503);
});


test("YouTube community links open a gallery and expose all images inline to Discord", async ({ page, request }) => {
  const id = "UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG";
  await page.goto("/");
  await page.getByRole("textbox").fill(`https://youtube.com/post/${id}?surface=shorts&data=tracking`);
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page).toHaveURL(new RegExp(`/youtube/post/${id}$`));
  await expect(page.locator(".postCard .postMedia")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "YouTube creator" })).toBeVisible();
  const response = await request.get(`/youtube/post/${id}`, { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(response.status()).toBe(200);
  const head = (await response.text()).match(/<head>([\s\S]*?)<\/head>/)[1];
  const json = head.match(/<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/)[1];
  expect(JSON.parse(json).component.components.find(c => c.type === 12).items).toHaveLength(3);
  expect(Buffer.byteLength(json)).toBeLessThanOrEqual(3000);
});

for (const kind of ["watch", "shorts"]) test(`YouTube ${kind} has an official browser player and a Discord player preview`, async ({ page, request }) => {
  await page.goto(`/youtube/${kind}/jNQXAC9IVRw`);
  await expect(page.locator("iframe")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw");
  await expect(page.getByRole("heading", { name: "YouTube video fixture" })).toBeVisible();
  const response = await request.get(`/youtube/${kind}/jNQXAC9IVRw`, { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain('property="og:video" content="https://www.youtube.com/embed/jNQXAC9IVRw"');
});

test("YouTube missing and temporary failures have distinct HTTP responses", async ({ request }) => {
  const headers = { "User-Agent": "Discordbot/2.0" };
  expect((await request.get("/youtube/post/UgMissingPost12345", { headers })).status()).toBe(404);
  const temporary = await request.get("/youtube/post/UgTransientPost123", { headers });
  expect(temporary.status()).toBe(503);
  expect(temporary.headers()["cache-control"]).toContain("no-store");
  expect((await request.get("/youtube/watch/invalid")).status()).toBe(404);
});


test("language choice persists across navigation and reload, and can return to English", async ({ page }) => {
  await page.goto("/");
  await page.locator("#site-language").selectOption("fr");
  await expect(page.getByRole("button", { name: "Ouvrir le lien" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.getByRole("textbox").fill("https://youtube.com/watch?v=jNQXAC9IVRw");
  await page.getByRole("button", { name: "Ouvrir le lien" }).click();
  await expect(page.getByRole("button", { name: "Partager" })).toBeVisible();
  await expect(page.locator(".postCard")).toContainText("Durée: 1:01");
  await expect(page.locator(".postCard")).toContainText("12 J’aime");
  await page.reload();
  await expect(page.locator("#site-language")).toHaveValue("fr");
  await page.locator("#site-language").selectOption("en");
  await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
  await expect(page.locator(".postCard")).toContainText("Duration: 1:01");
});

test("YouTube domain replacement links resolve to the same pages and Discord galleries", async ({ request }) => {
  const id = "UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG";
  const headers = { "User-Agent": "Discordbot/2.0" };
  const post = await request.get(`/post/${id}?surface=shorts&data=tracking`, { headers });
  expect(post.status()).toBe(200);
  expect(await post.text()).toContain('id="discord:component-embed"');
  const video = await request.get("/watch?v=jNQXAC9IVRw&si=tracking", { headers });
  expect(new URL(video.url()).pathname).toBe("/youtube/watch/jNQXAC9IVRw");
  expect(new URL(video.url()).search).toBe("");
  const short = await request.get("/shorts/jNQXAC9IVRw", { headers });
  expect(short.status()).toBe(200);
  expect(await short.text()).toContain("https://www.youtube.com/embed/jNQXAC9IVRw");
  expect((await request.get("/watch?v=invalid")).status()).toBe(404);
});

test("mobile galleries enlarge images, navigate with keyboard and download a real attachment", async ({ page, request }) => {
  await page.goto("/post/UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG");
  await page.getByRole("button", { name: "Open image 1", exact: true }).click();
  const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible();
  await expect(dialog.locator("img")).toHaveAttribute("src", /community-1/);
  await expect.poll(() => dialog.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator("img")).toHaveAttribute("src", /community-2/);
  await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  const download = await request.get("/api/image?url=" + encodeURIComponent("https://yt3.ggpht.com/community-1=s640"));
  expect(download.status()).toBe(200);
  expect(download.headers()["content-disposition"]).toContain('attachment; filename="fxt-image.png"');
  expect((await request.get("/api/image?url=https://example.com/secret")).status()).toBe(400);
});

test("mobile sharing uses the current Fxt URL and unavailable pages translate safely", async ({ page, request }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: async data => { window.sharedPost = data; }, configurable: true }); });
  await page.goto("/youtube/watch/jNQXAC9IVRw");
  await page.getByRole("button", { name: "Share" }).click();
  expect(await page.evaluate(() => window.sharedPost.url)).toContain("/youtube/watch/jNQXAC9IVRw");
  const unavailable = await request.get("/unavailable?return=%2Fyoutube%2Fwatch%2FjNQXAC9IVRw&lang=fr");
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.text()).toContain("Temporairement indisponible");
  expect(await unavailable.text()).toContain("https://www.youtube.com/watch?v=jNQXAC9IVRw");
});

test("YouTube author links open a channel profile with videos, Shorts and community tabs", async ({ page }) => {
  await page.goto("/youtube/watch/jNQXAC9IVRw");
  await page.locator(".youtubeAuthor").click();
  await expect(page.getByRole("heading", { name: "YouTube creator", exact: true })).toBeVisible();
  await expect(page.locator(".profileAvatar")).toHaveAttribute("src", /avatar/);
  await expect(page.locator(".channelCounts")).toContainText("123 subscribers");
  await page.getByRole("link", { name: "Shorts", exact: true }).click();
  await expect(page.locator(".channelEntry h2")).toHaveText("Channel Short");
  await page.getByRole("link", { name: "Community posts", exact: true }).click();
  await expect(page.locator(".channelEntry h2")).toHaveText("Channel community post");
  await page.locator(".channelEntry a").click();
  await expect(page.locator(".youtubeAuthor")).toContainText("YouTube creator");
});

test("YouTube handles convert from the home page and direct aliases resolve", async ({ page, request }) => {
  await page.goto("/"); await page.getByRole("textbox").fill("https://youtube.com/@FixtureCreator");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.locator(".profileHandle")).toHaveText("@FixtureCreator");
  expect((await request.get("/@FixtureCreator")).status()).toBe(200);
  expect((await request.get("/channel/UCaaaaaaaaaaaaaaaaaaaaaa")).status()).toBe(200);
  expect((await request.get("/youtube/channel/@MissingChannel")).status()).toBe(404);
  expect((await request.get("/youtube/channel/@TransientChannel")).status()).toBe(503);
});

test("copy writes a single URL without whitespace or invisible characters to the clipboard", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.copiedFxt = text; } } }); });
  await page.goto("/youtube/watch/jNQXAC9IVRw");
  await page.getByRole("button", { name: "Copy Fxt link" }).click();
  const value = await page.evaluate(() => window.copiedFxt);
  expect(value).toMatch(/^https?:\/\/[^\s]+\/youtube\/watch\/jNQXAC9IVRw$/);
  expect(value).not.toMatch(/[\s\u200b-\u200d\ufeff]/);
  await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
});

test("channel pagination appends new items without duplicates and keeps existing cards on failure", async ({ page }) => {
  await page.goto("/youtube/channel/@FixtureCreator");
  await expect(page.locator(".channelEntry")).toHaveCount(1);
  await page.route("**/api/youtube-channel-more", route => route.fulfill({ status: 503, json: { state: "unavailable" } }));
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not load more" })).toContainText("Could not load more");
  await expect(page.locator(".channelEntry")).toHaveCount(1);
  await page.unroute("**/api/youtube-channel-more");
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(page.locator(".channelEntry")).toHaveCount(2);
  await expect(page.locator(".channelEntry").last()).toContainText("Next channel video");
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);
});

test("old YouTube links and video timestamps survive browser playback, sharing and Discord previews", async ({ page, request }) => {
  await page.goto("/"); await page.getByRole("textbox").fill("https://youtu.be/jNQXAC9IVRw?t=1m30s&si=tracking");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page).toHaveURL(/\/youtube\/watch\/jNQXAC9IVRw\?t=90$/);
  await expect(page.locator("iframe")).toHaveAttribute("src", /\?start=90$/);
  const response = await request.get("/watch?v=jNQXAC9IVRw&t=90", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(await response.text()).toContain("https://www.youtube.com/embed/jNQXAC9IVRw?start=90");
  expect((await request.get("/c/LegacyChannel")).status()).toBe(200);
  expect((await request.get("/user/LegacyName/shorts")).status()).toBe(200);
});

test("French labels include YouTube counts and relative dates", async ({ page }) => {
  await page.goto("/youtube/channel/@FixtureCreator");
  await page.locator("#site-language").selectOption("fr");
  await expect(page.locator(".channelCounts")).toContainText("123 abonnés");
  await expect(page.getByRole("button", { name: "Charger la suite" })).toBeVisible();
});

test("mobile gallery supports swiping, zooming and a graceful fullscreen fallback", async ({ page }) => {
  await page.goto("/post/UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG");
  await page.getByRole("button", { name: "Open image 1", exact: true }).click();
  const viewport = page.locator(".galleryViewport");
  // Use real active pointer events so capture and gesture tracking match a drag.
  const box = await viewport.boundingBox();
  await page.mouse.move(box.x + box.width * .8, box.y + 5); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .2, box.y + 5, { steps: 4 }); await page.mouse.up();
  await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", /community-2/);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toHaveText("150%");
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toHaveText("100%");
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click();
  expect(await page.evaluate(() => Boolean(document.fullscreenElement)) || await page.getByRole("status").count() > 0).toBeTruthy();
});

test("service status checks public sample parsing and exposes a readable dashboard", async ({ page, request }) => {
  const response = await request.get("/api/health"); expect(response.status()).toBe(200);
  const health = await response.json(); expect(health.status).toBe("operational"); expect(health.checks).toHaveLength(7);
  await page.goto("/status");
  await expect(page.getByText("All checks passed", { exact: true })).toBeVisible();
  await page.locator("#site-language").selectOption("fr");
  await expect(page.getByRole("heading", { name: "État des services" })).toBeVisible();
});

test("two-finger pinch enlarges the gallery image without navigating away", async ({ page }) => {
  await page.goto("/post/UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG");
  await page.getByRole("button", { name: "Open image 1", exact: true }).click();
  const viewport = page.locator(".galleryViewport"); const box = await viewport.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const middle = box.x + box.width / 2, y = box.y + Math.min(5, box.height / 2);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: middle - 30, y, id: 1 }, { x: middle + 30, y, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: middle - 60, y, id: 1 }, { x: middle + 60, y, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("button", { name: "Reset zoom" })).not.toHaveText("100%");
  await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", /community-1/);
  await cdp.detach();
});


test("Discord account/server integration is removed while X and YouTube previews remain", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("textbox").fill("https://discord.com/users/1509191640743546891");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter an X/Twitter" })).toBeVisible();
  expect((await request.get("/discord/users/1509191640743546891")).status()).toBe(404);
  expect((await request.get("/discord/invite/discord-developers")).status()).toBe(404);
  const post = await request.get("/GodoffuryN/status/2120247287821529191", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(await post.text()).toContain('id="discord:component-embed"');
});


test("one ordinary post link exposes all twelve photos through one navigable gallery of four-photo panels", async ({ page, request }) => {
  const path = "/TakhiAI/status/2121376693227294813";
  const response = await request.get(path, { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(response.status()).toBe(200);
  const html = await response.text();
  const raw = html.match(/<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const galleries = JSON.parse(raw).component.components.filter(component => component.type === 12);
  expect(galleries).toHaveLength(1);
  expect(galleries[0].items).toHaveLength(3);
  for (const item of galleries[0].items) {
    const image = await request.get(item.media.url);
    expect(image.status()).toBe(200); expect(image.headers()["content-type"]).toBe("image/jpeg");
    const bytes = await image.body(); expect(bytes.subarray(0, 2)).toEqual(Buffer.from([255,216]));
  }
  await page.goto(path); await expect(page.locator(".galleryThumbnail")).toHaveCount(12);
  expect((await request.get("/api/post-mosaic/TakhiAI/2121376693227294813/3.jpg")).status()).toBe(404);
  expect((await request.get("/api/post-mosaic/TakhiAI/2121376693227294813/0.jpg")).status()).toBe(404);
});


test("four-image panels slide in the website viewer without returning to the post", async ({ page }) => {
  await page.goto("/TakhiAI/status/2121376693227294813");
  await page.getByRole("button", { name: "Panels (4 images)" }).click();
  await expect(page.locator(".galleryThumbnail")).toHaveCount(3);
  await page.getByRole("button", { name: "Open image 1", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("img")).toHaveAttribute("src", /1-v3\.jpg$/);
  await expect.poll(() => dialog.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const box = await page.locator(".galleryViewport").boundingBox();
  await page.mouse.move(box.x + box.width * .8, box.y + 5); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .2, box.y + 5, { steps: 4 }); await page.mouse.up();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("img")).toHaveAttribute("src", /2-v3\.jpg$/);
  await page.getByRole("button", { name: "Next image" }).click();
  await expect(dialog.locator("img")).toHaveAttribute("src", /3-v3\.jpg$/);
  await expect(page).toHaveURL(/TakhiAI\/status\/2121376693227294813$/);
});


test("Pixiv artwork links open all images, link to the artist and provide grouped Discord previews", async ({ page, request }) => {
  await page.goto("/"); await page.getByRole("textbox").fill("https://www.pixiv.net/en/artworks/109546448");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.getByRole("heading", { name: "Pixiv gallery fixture" })).toBeVisible();
  await expect(page.locator(".galleryThumbnail")).toHaveCount(12);
  const response = await request.get("/pixiv/artworks/109546448", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(response.status()).toBe(200);
  const html = await response.text(), raw = html.match(/<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const gallery = JSON.parse(raw).component.components.find(c => c.type === 12); expect(gallery.items).toHaveLength(3);
  const panel = await request.get(gallery.items[0].media.url); expect(panel.status()).toBe(200); expect(panel.headers()["content-type"]).toBe("image/jpeg");
  await page.locator(".youtubeAuthor").click(); await expect(page.getByRole("heading", { name: "Pixiv artist" })).toBeVisible();
  await expect(page.locator(".pixivGrid .pixivWork")).toHaveCount(1);
  await expect(page.locator(".pixivWorkTitle")).toContainText("Pixiv gallery fixture");
  await expect(page.locator(".pixivWorkImage img")).toHaveAttribute("src", /pixiv-image/);
  await page.locator(".pixivGrid .channelEntry a").click(); await expect(page.getByRole("heading", { name: "Pixiv gallery fixture" })).toBeVisible();
});

test("Pixiv image relays return inline previews, downloadable files and genuine source errors", async ({ request }) => {
  const url = "https://i.pximg.net/img-master/img/2023/07/02/17/06/08/109546448_p0_master1200.jpg";
  const image = await request.get("/api/pixiv-image?url=" + encodeURIComponent(url)); expect(image.status()).toBe(200); expect(image.headers()["content-disposition"]).toBeUndefined();
  const download = await request.get("/api/pixiv-image?url=" + encodeURIComponent(url) + "&download=1"); expect(download.headers()["content-disposition"]).toContain("attachment");
  expect((await request.get("/artworks/109546448")).status()).toBe(200);
  expect((await request.get("/pixiv/artworks/99999999")).status()).toBe(404);
  expect((await request.get("/pixiv/artworks/88888888", { headers: { "User-Agent": "Discordbot/2.0" } })).status()).toBe(503);
});

test("Download selects original X photos even in panel mode and saves one file or a ZIP", async ({ page }) => {
  await page.goto("/TakhiAI/status/2121376693227294813");
  await page.getByRole("button", { name: "Panels (4 images)" }).click();
  const open = page.getByRole("button", { name: "Download ↓", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Download images" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(12);
  const checked = dialog.locator('input[type="checkbox"]:checked');
  const invert = dialog.getByRole("button", { name: "Invert selection" });
  await dialog.getByRole("button", { name: "Select all" }).click();
  await expect(checked).toHaveCount(12);
  await invert.click();
  await expect(checked).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: "Image 1", exact: true }).check();
  await invert.click();
  await expect(checked).toHaveCount(11);
  await expect(dialog.getByRole("checkbox", { name: "Image 1", exact: true })).not.toBeChecked();
  await invert.click();
  await expect(checked).toHaveCount(1);
  await dialog.getByRole("checkbox", { name: "Image 1", exact: true }).uncheck();
  await expect(dialog.getByRole("button", { name: "Download selected" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "Image 1", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Image 2", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Image 2", exact: true }).uncheck();
  await dialog.getByRole("checkbox", { name: "Image 3", exact: true }).check();
  const zipPending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download ZIP" }).click();
  const zip = await zipPending;
  expect(zip.suggestedFilename()).toBe("fxt-TakhiAI.zip");
  const files = unzipSync(await readFile(await zip.path()));
  expect(Object.keys(files)).toEqual(["fxt-image-1.jpg", "fxt-image-3.jpg"]);
  for (const bytes of Object.values(files)) expect([...bytes.subarray(0, 2)]).toEqual([255, 216]);

  await open.click();
  await dialog.getByRole("checkbox", { name: "Image 2", exact: true }).check();
  const singlePending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download selected" }).click();
  const single = await singlePending;
  expect(single.suggestedFilename()).toBe("fxt-image-2.jpg");
  expect((await readFile(await single.path())).subarray(0, 2)).toEqual(Buffer.from([255, 216]));
});


test("custom video player plays, seeks, changes speed and volume, and loops", async ({ page }) => {
  // Generate a tiny real video locally: no dependency on X or the public network.
  const folder = await mkdtemp(join(tmpdir(), "fxt-player-"));
  let body;
  try {
    const file = join(folder, "fixture.webm");
    execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=96x64:r=5", "-t", "12", "-an", "-c:v", "libvpx", file]);
    body = await readFile(file);
  } finally { await rm(folder, { recursive: true, force: true }); }
  await page.route(/\/api\/video\?/, route => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
    const headers = { "accept-ranges": "bytes" };
    if (!range) return route.fulfill({ status: 200, contentType: "video/webm", headers, body });
    const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start > end) return route.fulfill({ status: 416, headers: { "content-range": "bytes */" + body.length } });
    return route.fulfill({ status: 206, contentType: "video/webm", headers: { ...headers, "content-range": "bytes " + start + "-" + end + "/" + body.length }, body: body.subarray(start, end + 1) });
  });
  await page.goto("/GodoffuryN/status/2120247287821529191");
  const player = page.getByRole("region", { name: "Video player" }).first();
  const video = player.locator("video");
  await expect(player.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect.poll(() => video.evaluate(el => el.duration)).toBeGreaterThan(10);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  await player.getByRole("button", { name: "Forward 5 seconds" }).click();
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThanOrEqual(5);
  await player.getByRole("button", { name: "Back 5 seconds" }).click();
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeLessThan(2);
  await player.getByRole("slider", { name: "Video progress" }).fill("8");
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThanOrEqual(7.9);
  await player.getByRole("combobox", { name: "Playback speed" }).selectOption("1.5");
  await expect.poll(() => video.evaluate(el => el.playbackRate)).toBe(1.5);
  await player.getByRole("slider", { name: "Volume", exact: true }).fill("0.4");
  await expect.poll(() => video.evaluate(el => el.volume)).toBeCloseTo(0.4);
  await player.getByRole("button", { name: "Mute", exact: true }).click();
  await expect.poll(() => video.evaluate(el => el.muted)).toBe(true);
  await player.getByRole("button", { name: "Unmute", exact: true }).click();
  await expect.poll(() => video.evaluate(el => el.muted)).toBe(false);
  await player.getByRole("button", { name: "Loop video" }).click();
  await expect.poll(() => video.evaluate(el => el.loop)).toBe(true);
  await player.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeLessThan(4);
  await expect(player.getByRole("button", { name: "Fullscreen", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("custom player handles unavailable video without removing the download link", async ({ page }) => {
  await page.route(/\/api\/video\?/, route => route.fulfill({ status: 503, body: "Video unavailable" }));
  await page.goto("/HoldingNuts_3D/status/2108712786863755502");
  const player = page.getByRole("region", { name: "Video player" });
  await expect(player.getByText("Video unavailable.", { exact: true })).toBeVisible();
  await expect(player.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download GIF ↓" })).toHaveAttribute("href", /\/api\/gif/);
  await page.goto("/HoldingNuts_3D/status/2108712786863755502/player");
  await expect(page.getByRole("region", { name: "Video player" })).toBeVisible();
});


test("profile search filters loaded posts without pretending to search all of X", async ({ page }) => {
  await page.goto("/HoldingNuts_3D?q=legacy%20animation");
  await expect(page.locator(".feedPost")).toHaveCount(1);
  await expect(page.locator(".feedText")).toContainText("A legacy animation");
  await page.goto("/HoldingNuts_3D?q=unmatched-query");
  await expect(page.getByText("No matching posts on this page.")).toBeVisible();
});

test("local favorites and appearance settings survive navigation", async ({ page }) => {
  await page.goto("/HoldingNuts_3D");
  await page.getByRole("button", { name: /Save favorite/ }).click();
  const settingsButton = page.getByRole("button", { name: /Settings/ });
  await expect(async () => {
    if ((await settingsButton.getAttribute("aria-expanded")) !== "true") await settingsButton.click();
    await expect(page.getByLabel("Theme", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.getByLabel("Theme", { exact: true }).selectOption("amoled");
  await page.getByLabel("Data saver").check();
  await expect(page.locator("html")).toHaveAttribute("data-theme","amoled");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme","amoled");
  await expect(page.locator("html")).toHaveAttribute("data-data-saver","true");
  await expect(page.getByRole("button", { name: /Remove favorite/ })).toBeVisible();
});


test("only the embedded player permits framing", async ({ request }) => {
  const page = await request.get("/HoldingNuts_3D/status/2108712786863755502");
  const player = await request.get("/HoldingNuts_3D/status/2108712786863755502/player");
  expect(page.headers()["x-frame-options"]).toBe("DENY");
  expect(player.status()).toBe(200);
  expect(player.headers()["x-frame-options"]).toBeUndefined();
  expect(player.headers()["x-content-type-options"]).toBe("nosniff");
});



test("Reddit public links, media gallery, comments, profiles and Discord preview", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("textbox").fill("https://www.reddit.com/r/Fixture/comments/abc123/test/?share=tracking");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page).toHaveURL(/\/reddit\/comments\/abc123$/);
  await expect(page.getByRole("heading", { name: "Reddit gallery fixture" })).toBeVisible();
  await expect(page.locator(".galleryThumbnail")).toHaveCount(2);
  await expect(page.getByText("A fixture comment")).toBeVisible();
  const preview = await request.get("/reddit/comments/abc123", { headers: { "User-Agent": "Discordbot/2.0" } });
  expect(preview.status()).toBe(200);
  expect(await preview.text()).toContain('id="discord:component-embed"');
  await page.getByRole("link", { name: "r/Fixture", exact: true }).click();
  await expect(page).toHaveURL(/\/reddit\/r\/Fixture$/);
  await expect(page.getByRole("link", { name: "Reddit gallery fixture" })).toBeVisible();
  const alias = await request.get("/r/Fixture/comments/abc123/test", { maxRedirects: 0 });
  expect(alias.status()).toBe(307);
  expect(alias.headers().location).toContain("/reddit/comments/abc123");
  const share = await request.get("/reddit/share/Fixture/ShortToken", { maxRedirects: 0 });
  expect(share.status()).toBe(307);
  expect(share.headers().location).toContain("/reddit/comments/abc123");
  expect((await request.get("/api/reddit-preview?id=missing")).status()).toBe(404);
  expect((await request.get("/api/reddit-preview?id=outage")).status()).toBe(503);
});
