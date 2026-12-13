import { describe, it } from "node:test";
import { strict as assertStrict } from "node:assert";
import { handlePixivAlias, handlePixivDiscord } from "../app/middleware/pixiv.mjs";
import { handleYoutubeLegacy, handleYoutubeHandle } from "../app/middleware/youtube.mjs";
import { handleXMediaAlias, handleXStatusDiscord } from "../app/middleware/x.mjs";

function makeRequest(pathname, userAgent = "") {
  const url = new URL(`http://localhost${pathname}`);
  const nextUrl = {
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    origin: url.origin,
    href: url.href,
    protocol: url.protocol,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    clone() {
      return {
        pathname: this.pathname,
        search: this.search,
        hash: this.hash,
        origin: this.origin,
        href: this.href,
        protocol: this.protocol,
        host: this.host,
        hostname: this.hostname,
        port: this.port,
        clone: this.clone
      };
    }
  };
  return {
    nextUrl,
    headers: { get: (key) => key === "user-agent" ? userAgent : null }
  };
}

// ── Pixiv ──
describe("middleware/pixiv", () => {
  it("redirects /artworks/123 to /pixiv/artworks/123", () => {
    const req = makeRequest("/artworks/123");
    const res = handlePixivAlias(req);
    assertStrict.ok(res, "should return a response");
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/pixiv/artworks/123");
  });

  it("redirects /fr/artworks/456 to /pixiv/artworks/456", () => {
    const req = makeRequest("/fr/artworks/456");
    const res = handlePixivAlias(req);
    assertStrict.ok(res);
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/pixiv/artworks/456");
  });

  it("returns null for non-pixiv paths", () => {
    const req = makeRequest("/foo/bar");
    assertStrict.strictEqual(handlePixivAlias(req), null);
  });

  it("rewrites Discordbot /pixiv/artworks/789 to /api/pixiv-preview", () => {
    const req = makeRequest("/pixiv/artworks/789", "Discordbot/1.0");
    const res = handlePixivDiscord(req, true);
    assertStrict.ok(res);
  });

  it("returns null for Discordbot=false on pixiv preview", () => {
    const req = makeRequest("/pixiv/artworks/789");
    assertStrict.strictEqual(handlePixivDiscord(req, false), null);
  });
});

// ── YouTube ──
describe("middleware/youtube", () => {
  it("redirects /c/name to /youtube/channel/c~name", () => {
    const req = makeRequest("/c/name");
    const res = handleYoutubeLegacy(req);
    assertStrict.ok(res);
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/youtube/channel/c~name");
  });

  it("redirects /user/name/posts to /youtube/channel/user~name?tab=posts", () => {
    const req = makeRequest("/user/name/posts");
    const res = handleYoutubeLegacy(req);
    assertStrict.ok(res);
    const loc = res.headers.get("location");
    assertStrict.ok(loc.includes("/youtube/channel/user~name"));
    assertStrict.ok(loc.includes("tab=posts"));
  });

  it("redirects /@handle to /youtube/channel/@handle", () => {
    const req = makeRequest("/@handle");
    const res = handleYoutubeHandle(req);
    assertStrict.ok(res);
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/youtube/channel/@handle");
  });

  it("redirects /@handle/videos with tab param", () => {
    const req = makeRequest("/@handle/videos");
    const res = handleYoutubeHandle(req);
    assertStrict.ok(res);
    assertStrict.ok(res.headers.get("location").includes("tab=videos"));
  });

  it("returns null for non-youtube paths", () => {
    assertStrict.strictEqual(handleYoutubeLegacy(makeRequest("/foo")), null);
    assertStrict.strictEqual(handleYoutubeHandle(makeRequest("/foo")), null);
  });
});

// ── X/Twitter ──
describe("middleware/x", () => {
  it("redirects /user/status/123/photo/1 to /user/status/123", () => {
    const req = makeRequest("/user/status/123/photo/1");
    const res = handleXMediaAlias(req, false);
    assertStrict.ok(res);
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/user/status/123");
  });

  it("redirects /i/web/status/456 to /i/status/456", () => {
    const req = makeRequest("/i/web/status/456");
    const res = handleXMediaAlias(req, false);
    assertStrict.ok(res);
    assertStrict.strictEqual(res.headers.get("location"), "http://localhost/i/status/456");
  });

  it("rewrites Discordbot /user/status/789 to /api/discord-preview", () => {
    const req = makeRequest("/user/status/789", "Discordbot/1.0");
    const res = handleXStatusDiscord(req, true);
    assertStrict.ok(res);
  });

  it("returns null for Discordbot=false on x status", () => {
    const req = makeRequest("/user/status/789");
    assertStrict.strictEqual(handleXStatusDiscord(req, false), null);
  });

  it("returns null for non-x paths", () => {
    assertStrict.strictEqual(handleXMediaAlias(makeRequest("/foo")), null);
    assertStrict.strictEqual(handleXStatusDiscord(makeRequest("/foo")), null);
  });
});