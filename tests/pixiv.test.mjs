import test from "node:test";
import assert from "node:assert/strict";
import { normalizePixivUrl, pixivImageSource } from "../app/pixiv-url.mjs";
import { pixivText, parsePixivArtwork, parsePhixivArtwork, getPixivArtwork, getPixivUser, phixivStatusId, pixivProfileOptions, pixivProfilePath } from "../app/pixiv-data.mjs";
import { pixivComponent, pixivPanels } from "../app/pixiv-preview.mjs";
import { servePixivImage } from "../app/pixiv-images.mjs";
const id = "109546448";
const image = page => `https://i.pximg.net/img-master/img/2023/07/02/17/06/08/${id}_p${page}_master1200.jpg`;
const pages = count => Array.from({ length: count }, (_value, index) => ({ urls: { regular: image(index), original: image(index) }, width: 800, height: 1200 }));
const detail = { illustId: id, illustTitle: "An illustration", userId: "69634878", userName: "Artist", description: "Text<br>line &amp; test<script>bad()</script>", pageCount: 12, tags: { tags: [{ tag: "R-18" }] }, xRestrict: 1 };
test("Pixiv artwork and profile URL formats are accepted without tracking or lookalike hosts", () => {
  for (const url of [`https://www.pixiv.net/en/artworks/${id}?tracking=1`, `pixiv.net/artworks/${id}`, `https://www.pixiv.net/member_illust.php?mode=medium&illust_id=${id}`]) assert.equal(normalizePixivUrl(url), `/pixiv/artworks/${id}`);
  assert.equal(normalizePixivUrl("https://www.pixiv.net/users/69634878/artworks"), "/pixiv/users/69634878");
  for (const url of ["https://pixiv.net.evil.test/artworks/123", "https://user@pixiv.net/artworks/123", "https://pixiv.net:444/artworks/123", "https://pixiv.net/artworks/../"]) assert.equal(normalizePixivUrl(url), null);
  assert.equal(pixivImageSource("https://i.pximg.net.evil.test/img-master/a.jpg"), null);
});
test("Pixiv metadata safely decodes text and preserves every photo and spoiler flag", () => {
  const item = parsePixivArtwork(detail, pages(12), id); assert.equal(item.images.length, 12); assert.equal(item.sensitive, true); assert.equal(item.description, "Text\nline & test");
  assert.equal(parsePixivArtwork({ ...detail, illustId: "123" }, pages(12), id), null);
  const payload = JSON.parse(pixivComponent(item, "https://fxt.test")); assert.equal(payload.component.spoiler, true); assert.equal(payload.component.components.find(c => c.type === 12).items.length, 3);
  assert.equal(pixivPanels({ ...item, images: pages(56).map(p => ({ regular: p.urls.regular })) }).length, 10);
  assert.equal(pixivText('&lt;img src=x onerror=alert(1)&gt;'), '<img src=x onerror=alert(1)>');
});
test("documented Phixiv fallback verifies artwork identity and reconstructs uniform page URLs from first and last pages", () => {
  const make = index => ({ id, account: { id: "69634878", display_name: "Artist" }, content: '<strong><a href="x">Title</a></strong><br>By Artist #R-18', media_attachments: [{ type: "image", url: image(index).replace('https://i.pximg.net/', 'https://www.phixiv.net/i/') }] });
  const item = parsePhixivArtwork(make(0), make(55), id); assert.equal(item.images.length, 56); assert.equal(item.complete, true); assert.equal(item.likes, null); assert.equal(item.sensitive, true);
  assert.equal(parsePhixivArtwork(make(0), { ...make(55), id: "1671" }, id), null);
  assert.equal(phixivStatusId(id, 0, 2), "144403842288582656");
});
test("direct Pixiv reads and source failures are distinct, with verified author fallback for restricted profiles", async () => {
  const fetcher = async url => String(url).includes(`/illust/${id}/pages`) ? Response.json({ error: false, body: pages(12) }) : Response.json({ error: false, body: detail });
  assert.equal((await getPixivArtwork(id, fetcher)).item.images.length, 12);
  assert.equal((await getPixivArtwork("bad", fetcher)).state, "not-found");
  assert.equal((await getPixivArtwork(id, async () => new Response(null, { status: 404 }))).state, "not-found");
  assert.equal((await getPixivArtwork(id, async () => new Response(null, { status: 503 }))).state, "unavailable");
  const user = await getPixivUser("69634878", id, async url => String(url).includes('/ajax/user/') ? new Response(null, { status: 403 }) : fetcher(url));
  assert.equal(user.user.name, "Artist"); assert.equal(user.user.limited, true);
  assert.equal((await getPixivUser("999", id, async url => String(url).includes('/ajax/user/') ? new Response(null, { status: 403 }) : fetcher(url))).user, null);
});
test("Pixiv image relay supplies required provenance and safe inline or attachment responses", async () => {
  const request = new Request("https://fxt.test/api/pixiv-image?url=" + encodeURIComponent(image(0)) + "&download=1");
  const response = await servePixivImage(request, async (_url, options) => { assert.equal(options.headers.Referer, "https://www.pixiv.net/"); assert.equal(options.redirect, "error"); return new Response(new Uint8Array([255,216,255]), { headers: { "Content-Type": "image/jpeg" } }); });
  assert.equal(response.status, 200); assert.match(response.headers.get('content-disposition'), /attachment/);
  assert.equal((await servePixivImage(new Request("https://fxt.test/api/pixiv-image?url=https://example.com/secret"))).status, 400);
});

test("Pixiv portfolio uses batched artwork metadata and paginates without loading full illustrations", async () => {
  const userId = "69634878";
  const ids = Array.from({ length: 25 }, (_, i) => String(1000 + i));
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/profile/all")) return Response.json({ error: false, body: { illusts: Object.fromEntries(ids.map(id => [id, null])), manga: { "999": null } } });
    if (parsed.pathname.endsWith("/profile/illusts")) return Response.json({ error: false, body: { works: Object.fromEntries(parsed.searchParams.getAll("ids[]").map(id => [id, { id, userId, title: "Work " + id, url: image(0), pageCount: 2, xRestrict: 0 }])) } });
    return Response.json({ error: false, body: { userId, name: "Artist", following: 12, background: { url: "https://i.pximg.net/background/banner.jpg" }, social: { twitter: { url: "https://x.com/artist" }, invalid: { url: "javascript:alert(1)" } } } });
  };
  const first = (await getPixivUser(userId, undefined, fetcher)).user;
  assert.equal(first.cards.length, 24); assert.equal(first.cards[0].id, "1024"); assert.equal(first.pageCount, 2);
  assert.equal(first.cards[0].thumbnail, image(0)); assert.equal(first.links.length, 1); assert.equal(first.following, 12); assert.ok(first.banner);
  assert.equal(calls.length, 3);
  const second = (await getPixivUser(userId, undefined, fetcher, { page: 2 })).user;
  assert.deepEqual(second.cards.map(card => card.id), ["1000", "999"]);
  const manga = (await getPixivUser(userId, undefined, fetcher, { tab: "manga" })).user;
  assert.equal(manga.cards[0].type, "manga");
});
test("Pixiv profile/top restores artwork cards when all fails, and does not trust foreign metadata", async () => {
  const userId = "69634878";
  const user = (await getPixivUser(userId, undefined, async url => {
    if (url.includes("/profile/all")) return new Response(null, { status: 503 });
    if (url.includes("/profile/top")) return Response.json({ error: false, body: { illusts: { "100": { id: "100", userId, title: "Public work", url: image(0), xRestrict: 1 }, "101": { id: "101", userId: "999", title: "Foreign work", url: image(0) } }, manga: {} } });
    if (url.includes("/profile/illusts")) return new Response(null, { status: 503 });
    return Response.json({ error: false, body: { userId, name: "Artist" } });
  })).user;
  assert.equal(user.limited, true); assert.equal(user.cards.length, 2);
  assert.equal(user.cards[0].thumbnail, null); assert.equal(user.cards[1].sensitive, true);
});
test("a successful Pixiv profile with an empty listing keeps the verified source artwork", async () => {
  const userId = "69634878";
  const user = (await getPixivUser(userId, id, async url => {
    if (url.includes("/profile/")) return Response.json({ error: false, body: { illusts: [], manga: [] } });
    if (url.includes("/ajax/user/")) return Response.json({ error: false, body: { userId, name: "Artist" } });
    if (url.includes("/pages")) return Response.json({ error: false, body: pages(12) });
    return Response.json({ error: false, body: detail });
  })).user;
  assert.equal(user.limited, true); assert.equal(user.cards.length, 1); assert.equal(user.cards[0].id, id);
});
test("a public artwork supplies same-author work IDs when Pixiv listing is empty", async () => {
  const userId = "69634878";
  const user = (await getPixivUser(userId, id, async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/profile/illusts")) return Response.json({ error: false, body: { works: { "1234": { id: "1234", userId, title: "Another work", url: image(0), illustType: 0 } } } });
    if (parsed.pathname.includes("/profile/")) return Response.json({ error: false, body: { illusts: [], manga: [] } });
    if (parsed.pathname.includes("/ajax/user/")) return Response.json({ error: false, body: { userId, name: "Artist" } });
    if (parsed.pathname.endsWith("/pages")) return Response.json({ error: false, body: pages(12) });
    return Response.json({ error: false, body: { ...detail, userIllusts: { [id]: null, "1234": null, "1235": { id: "1235", userId: "999" } } } });
  })).user;
  assert.equal(user.limited, true);
  assert.deepEqual(user.cards.map(card => card.id), [id, "1234"]);
  assert.equal(user.cards[1].title, "Another work");
  assert.equal(user.cards[1].type, "illustrations");
});
test("one missing category cannot discard valid Pixiv artwork IDs", async () => {
  const userId = "69634878";
  const user = (await getPixivUser(userId, undefined, async url => {
    if (url.includes("/profile/all")) return Response.json({ error: false, body: { illusts: { "1234": null } } });
    if (url.includes("/profile/top")) return Response.json({ error: false, body: { manga: { "1235": { id: "1235", userId, title: "Manga" } } } });
    if (url.includes("/profile/illusts")) return Response.json({ error: false, body: { works: {} } });
    return Response.json({ error: false, body: { userId, name: "Artist" } });
  })).user;
  assert.equal(user.limited, true);
  assert.deepEqual(user.artworks, ["1235", "1234"]);
});

test("filtered Pixiv catalogues expose public series metadata without reporting a complete empty portfolio", async () => {
  const userId = "69634878";
  const cover = "https://i.pximg.net/c/782x410_80_a2_g5/illust-series-cover-original/img/2026/01/01/01/01/01/cover.png";
  const fetcher = async url => {
    if (url.includes("/profile/all")) return Response.json({ error: false, body: { illusts: [], manga: [], shouldShowSensitiveNotice: true, mangaSeries: [{ id: "123", userId, title: "Series A", total: 3, url: cover }, { id: "124", userId, title: "Series B", total: 5, url: null }, { id: "125", userId: "999", title: "Foreign series" }] } });
    if (url.includes("/profile/top")) return Response.json({ error: false, body: { illusts: [], manga: [] } });
    return Response.json({ error: false, body: { userId, name: "Artist" } });
  };
  const profile = (await getPixivUser(userId, undefined, fetcher)).user;
  assert.equal(profile.limited, true); assert.equal(profile.sensitiveNotice, true); assert.equal(profile.counts.series, 2); assert.equal(profile.cards.length, 0);
  const series = (await getPixivUser(userId, undefined, fetcher, { tab: "series" })).user;
  assert.deepEqual(series.series.map(x => x.chapters), [5, 3]);
  assert.ok(series.series.every(x => x.thumbnail === null));
  assert.equal(pixivProfileOptions({ tab: "series" }).tab, "series");
  assert.equal(pixivProfilePath(userId, undefined, { tab: "series" }), "/pixiv/users/69634878?tab=series");
});
test("public safe series covers coexist with normal artworks", async () => {
  const userId = "69634878";
  const cover = "https://i.pximg.net/c/782x410_80_a2_g5/illust-series-cover-original/img/2026/01/01/01/01/01/cover.png";
  const fetcher = async url => {
    if (url.includes("/profile/all")) return Response.json({ error: false, body: { illusts: { "1234": null }, manga: [], mangaSeries: [{ id: "123", userId, title: "Series A", total: 3, url: cover, coverImageSl: 2 }] } });
    if (url.includes("/profile/illusts")) return Response.json({ error: false, body: { works: { "1234": { id: "1234", userId, title: "Work", url: image(0) } } } });
    return Response.json({ error: false, body: { userId, name: "Artist" } });
  };
  const profile = (await getPixivUser(userId, undefined, fetcher)).user;
  assert.equal(profile.cards.length, 1); assert.equal(profile.limited, false);
  const series = (await getPixivUser(userId, undefined, fetcher, { tab: "series" })).user;
  assert.equal(series.series[0].thumbnail, cover);
});
