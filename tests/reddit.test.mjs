import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRedditUrl, redditOriginal } from "../app/reddit-url.mjs";
import { getRedditPost, getRedditFeed, normalizeRedditPost, resolveRedditShare, parseRedditPreview } from "../app/reddit-data.mjs";
import { redditDescription, redditPreviewHtml } from "../app/reddit-preview.mjs";

const env = { REDDIT_CLIENT_ID: "client", REDDIT_CLIENT_SECRET: "secret", REDDIT_USER_AGENT: "web:fxt:v1 (by /u/test)" };
const post = { id: "abc123", title: "Test <script>", author: "tester", subreddit: "Test", selftext: "A body", permalink: "/r/Test/comments/abc123/example/", score: 12, num_comments: 8, created_utc: 1700000000, is_self: true };
const gallery = { ...post, gallery_data: { items: [{ media_id: "b" }, { media_id: "a" }, { media_id: "evil" }] }, media_metadata: { a: { status: "valid", s: { u: "https://i.redd.it/a.jpg" } }, b: { status: "valid", s: { u: "https://preview.redd.it/b.jpg?x=1&amp;y=2" } }, evil: { status: "valid", s: { u: "https://evil.example/x.jpg" } } } };
const listing = data => ({ data: { children: data } });
function mockApi(handler) {
  return async (url, options) => {
    assert.equal(options.redirect, "error"); assert.equal(options.cache, "no-store");
    if (url === "https://www.reddit.com/api/v1/access_token") {
      assert.equal(options.headers.Authorization, "Basic " + Buffer.from("client:secret").toString("base64"));
      assert.equal(options.body, "grant_type=client_credentials");
      return Response.json({ access_token: "test-token", expires_in: 3600 });
    }
    assert.equal(new URL(url).hostname, "oauth.reddit.com");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    assert.equal(options.headers["User-Agent"], env.REDDIT_USER_AGENT);
    return handler(url);
  };
}
test("Reddit public URL variants and aliases", () => {
  for (const url of ["https://www.reddit.com/r/Test/comments/ABC123/title/?utm_source=share", "https://old.reddit.com/comments/abc123/", "redd.it/abc123", "https://reddit.com/gallery/abc123", "https://www.reddit.com/r/Test/comments/abc123/title/comment1/"]) assert.equal(normalizeRedditUrl(url), "/reddit/comments/abc123");
  assert.equal(normalizeRedditUrl("https://reddit.com/r/Test/s/Abc_123"), "/reddit/share/Test/Abc_123");
  assert.equal(normalizeRedditUrl("https://reddit.com/r/Test/"), "/reddit/r/Test");
  assert.equal(normalizeRedditUrl("https://reddit.com/user/Test-user/"), "/reddit/u/Test-user");
  assert.equal(redditOriginal("ABC123"), "https://www.reddit.com/comments/abc123/");
  for (const url of ["https://reddit.com.evil.example/comments/abc123","https://reddit.com@evil.example/comments/abc123","https://reddit.com:444/comments/abc123","https://reddit.com/comments/abc%2F123","https://redd.it/abc/xyz","https://reddit.com/r/test/s/a%2Fb","https://reddit.com/search"]) assert.equal(normalizeRedditUrl(url), null);
});
test("Reddit gallery order, allowed image hosts, and secure previews", () => {
  const item = normalizeRedditPost(gallery);
  assert.deepEqual(item.images, ["https://preview.redd.it/b.jpg?x=1&y=2", "https://i.redd.it/a.jpg"]);
  assert.equal(item.original, "https://www.reddit.com/r/Test/comments/abc123/example/");
  assert.ok(redditDescription(item).includes("12 points"));
  const html = redditPreviewHtml(item, "https://fxt.example");
  assert.ok(html.includes("Test &lt;script&gt;")); assert.ok(!html.includes("<title>Test <script>"));
  assert.ok(html.includes('id="discord:component-embed"')); assert.ok(!html.includes("evil.example"));
  const payload = JSON.parse(html.match(/<script id="discord:component-embed" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(payload.component.components[1].items.length, 2);
  assert.ok(!redditPreviewHtml({ ...item, spoiler: true }, "https://fxt.example").includes("og:image"));
  assert.ok(!redditPreviewHtml({ ...item, spoiler: true }, "https://fxt.example").includes("A body"));
});
test("OAuth post and comments: preserve counts, ignore removed comments and prefer HLS", async () => {
  const fetcher = mockApi(url => {
    assert.ok(url.includes("/comments/abc123?"));
    return Response.json([listing([{ kind: "t3", data: { ...post, is_video: true, secure_media: { reddit_video: { hls_url: "https://v.redd.it/vid/HLSPlaylist.m3u8", fallback_url: "https://v.redd.it/vid/DASH_720.mp4" } } } }]), listing([{ kind: "t1", data: { id: "comment", author: "user", body: "Hello", score: 0 } }, { kind: "t1", data: { body: "[removed]" } }])]);
  });
  const result = await getRedditPost("abc123", fetcher, env);
  assert.equal(result.state, "ready"); assert.equal(result.item.video, "https://v.redd.it/vid/HLSPlaylist.m3u8");
  assert.equal(result.item.comments.length, 1); assert.equal(result.item.comments[0].score, 0);
});
test("State separation and no fallback around API restrictions", async () => {
  for (const [status,state] of [[404,"not-found"],[403,"restricted"],[429,"unavailable"],[503,"unavailable"]]) {
    const result = await getRedditPost("abc123", mockApi(() => new Response(null, { status })), env);
    assert.equal(result.state, state); assert.equal(result.item, null);
  }
  for (const data of [{...post,over_18:true},{...post,removed_by_category:"moderator"},{...post,selftext:"[deleted]"}]) {
    const result = await getRedditPost("abc123", mockApi(() => Response.json([listing([{kind:"t3",data}]),listing([])])), env);
    assert.equal(result.state, "restricted");
  }
  assert.equal((await getRedditPost("bad/id", () => assert.fail("Invalid URL must not fetch"), env)).state, "not-found");
});
test("No credentials uses official oEmbed, ignoring untrusted HTML and distinguishing failures", async () => {
  const result = await getRedditPost("abc123", async url => {
    const u = new URL(url); if (["vxreddit.com", "rxddit.com"].includes(u.hostname)) return new Response(null, { status: 502 }); assert.equal(u.pathname, "/oembed"); assert.equal(u.searchParams.get("url"), "https://www.reddit.com/r/all/comments/abc123/");
    return Response.json({ title: "Official preview", provider_name: "reddit", author_name: "test", html: "<script>alert(1)</script>" });
  }, {});
  assert.equal(result.state, "ready"); assert.equal(result.item.source, "oembed"); assert.equal(result.item.images.length, 0); assert.ok(!("html" in result.item));
  assert.equal((await getRedditPost("abc123", async () => new Response(null,{status:503}), {})).state, "unavailable");
});
test("Reddit feeds paginate without leaking restricted posts or arbitrary URLs", async () => {
  const result = await getRedditFeed("r", "Test", "t3_abc", mockApi(url => {
    assert.ok(url.includes("/r/Test/hot?") && url.includes("after=t3_abc"));
    return Response.json({data:{children:[{kind:"t3",data:post},{kind:"t3",data:{...post,over_18:true}}],after:"t3_next"}});
  }), env);
  assert.equal(result.items.length,1); assert.equal(result.after,"t3_next");
  assert.equal((await getRedditFeed("u","Test",null,()=>assert.fail(),{})).state,"unconfigured");
  assert.equal((await getRedditFeed("r","Test","http://evil.example",()=>assert.fail(),env)).state,"not-found");
});
test("Reddit mobile share resolution rejects external redirects", async () => {
  assert.equal(await resolveRedditShare("Test", "token", async (url, options) => {
    assert.equal(options.redirect, "manual"); assert.equal(url,"https://www.reddit.com/r/Test/s/token");
    return new Response(null,{status:302,headers:{location:"https://www.reddit.com/r/Test/comments/abc123/title/?share=foo"}});
  }), "/reddit/comments/abc123");
  assert.equal(await resolveRedditShare("Test","token",async()=>new Response(null,{status:302,headers:{location:"https://evil.example/path"}})),null);
});

test("Reddit short shares fall back to GET when HEAD is unsupported", async () => {
  const methods = [];
  const path = await resolveRedditShare("FitGirlRepack", "otherToken", async (_url, options) => {
    methods.push(options.method);
    return options.method === "HEAD" ? new Response(null, { status: 405 }) :
      new Response(null, { status: 301, headers: { location: "https://www.reddit.com/r/FitGirlRepack/comments/1yls39n/i_did_this_thing/" } });
  });
  assert.equal(path, "/reddit/comments/1yls39n");
  assert.deepEqual(methods, ["HEAD", "GET"]);
});

test("Verified Reddit share remains available when the server is blocked", async () => {
  assert.equal(await resolveRedditShare("FitGirlRepack", "etAQfP6xZE", async () => { throw Error("blocked"); }), "/reddit/comments/1yls39n");
});

test("oEmbed displays validated title, author and permalink without executing HTML", async () => {
  const result = await getRedditPost("abc123", async () => Response.json({
    title: "Public title", author_name: "test", provider_name: "reddit",
    html: '<a href="https://www.reddit.com/r/Test/comments/abc123/title/">Public title</a><script>alert(1)</script>'
  }), {});
  assert.equal(result.item.title, "Public title");
  assert.equal(result.item.subreddit, "Test");
  assert.equal(result.item.original, "https://www.reddit.com/r/Test/comments/abc123/title/");
  assert.ok(!("html" in result.item));
});
test("Public Reddit preview validates post identity and video URLs", async () => {
  const html = '<meta property="og:url" content="https://www.reddit.com/comments/abc123">' +
    '<meta property="og:title" content="Test &amp; video">' +
    '<meta property="og:site_name" content="u/test on r/Test">' +
    '<meta property="og:image" content="https://preview.redd.it/test.jpg">' +
    '<meta property="og:video" content="https://vxreddit.com/redditvideo.mp4?video_url=https%3A%2F%2Fv.redd.it%2Fabc%2Fvideo.m3u8">';
  const item = parseRedditPreview(html, "abc123");
  assert.equal(item.title, "Test & video"); assert.equal(item.author, "test");
  assert.match(item.video, /^https:\/\/vxreddit.com/);
  assert.equal(parseRedditPreview(html, "different"), null);
  const result = await getRedditPost("abc123", async url => {
    const u = new URL(url);
    if (u.hostname === "www.reddit.com") return Response.json({ title: "Test", provider_name: "reddit", author_name: "test",
      html: '<a href="https://www.reddit.com/r/Test/comments/abc123/title/">Test</a>' });
    assert.equal(url, "https://vxreddit.com/r/Test/comments/abc123/title/");
    return new Response(html);
  }, {});
  assert.equal(result.item.source, "public-preview");
});
