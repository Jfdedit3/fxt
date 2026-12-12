import test from "node:test";
import assert from "node:assert/strict";
import { getProfile, getTimeline } from "../app/profile-data.mjs";
import { getPostResult } from "../app/post-data.mjs";
import { fetchApi } from "../app/upstream.mjs";

const author = { id: "123456", screen_name: "HoldingNuts_3D", name: "HoldingNuts", followers: 100 };
const post = { id: "2111273616495333805", author, text: "Regression fixture", media: { all: [] } };

test("HoldingNuts_3D survives false 404 responses from both profile endpoints", async () => {
  const result = await getProfile("HoldingNuts_3D", async url => url.includes("/statuses") ? Response.json({ code: 200, results: [post, post] }) : new Response(null, { status: 404 }));
  assert.equal(result.state, "ready");
  assert.equal(result.user.screen_name, "HoldingNuts_3D");
});

test("a broken v2 lookup falls back to the legacy profile endpoint", async () => {
  const result = await getProfile("HoldingNuts_3D", async url => url.includes("/2/") ? Response.json({ code: 404 }) : Response.json({ code: 200, user: author }));
  assert.equal(result.state, "ready");
});

test("temporary profile failures are not misreported as a deleted account", async () => {
  const result = await getProfile("HoldingNuts_3D", async url => url.includes("/statuses") ? new Response(null, { status: 503 }) : new Response(null, { status: 404 }));
  assert.equal(result.state, "unavailable");
  const absent = await getProfile("MissingUser", async () => new Response(null, { status: 404 }));
  assert.equal(absent.state, "not-found");
});

test("transient errors are retried and timeline lookup can use the stable user ID", async () => {
  let calls = 0;
  const response = await fetchApi("https://api.fxtwitter.com/test", async () => ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({ code: 200 }));
  assert.equal(response.state, "ready"); assert.equal(calls, 2);
  const timeline = await getTimeline("HoldingNuts_3D", { userId: author.id }, async url => url.includes("id:123456") ? Response.json({ results: [post], cursor: {} }) : new Response(null, { status: 404 }));
  assert.equal(timeline.state, "ready");
});

test("malformed posts, API error objects and unrelated IDs are rejected", async () => {
  for (const value of [{ error: "unavailable" }, { ...post, id: "999" }, { ...post, author: null }]) {
    const result = await getPostResult("HoldingNuts_3D", post.id, async () => Response.json({ status: value }));
    assert.equal(result.state, "unavailable"); assert.equal(result.post, null);
  }
  const missing = await getPostResult("HoldingNuts_3D", post.id, async () => new Response(null, { status: 404 }));
  assert.equal(missing.state, "not-found");
  const invalid = await getPostResult("NASA", "1", async () => new Response(null, { status: 400 }));
  assert.equal(invalid.state, "unavailable");
  const valid = await getPostResult("i", post.id, async () => Response.json({ status: post }));
  assert.equal(valid.post.author.screen_name, author.screen_name);
});

test("avatar links can recover a profile directly by its public numeric ID", async () => {
  const result = await getProfile("HoldingNuts_3D", async url => url.endsWith("/id:123456") ? Response.json({ user: author }) : new Response(null, { status: 404 }), "123456");
  assert.equal(result.state, "ready");
  assert.equal(result.user.id, "123456");
});

test("vxTwitter restores posts after Fx 404 or 400 and maps media and statistics", async () => {
  for (const status of [404, 400, 503]) {
    const result = await getPostResult("i", post.id, async url => url.startsWith("https://api.vxtwitter.com/") ?
      Response.json({ tweetID: post.id, user_screen_name: "Alice", user_name: "Alice", text: "Recovered", likes: 7, retweets: 2, media_extended: [{ type: "image", url: "https://pbs.twimg.com/media/photo.jpg", size: { width: 800, height: 600 } }, { type: "video", url: "https://video.twimg.com/tweet_video/gif.mp4" }], mediaURLs: ["https://pbs.twimg.com/media/photo.jpg"] }) :
      new Response(null, { status }));
    assert.equal(result.state, "ready");
    assert.equal(result.post.author.screen_name, "Alice");
    assert.equal(result.post.reposts, 2);
    assert.deepEqual(result.post.media.all.map(item => item.type), ["photo", "gif"]);
    assert.equal(result.post.media.all[0].width, 800);
  }
});

test("post lookup distinguishes mixed failures from unanimous not found", async () => {
  for (const status of [400, 429, 503]) {
    const result = await getPostResult("alice", post.id, async url => new Response(null, { status: url.includes("api.vxtwitter") ? status : 404 }));
    assert.equal(result.state, "unavailable");
  }
  const wrong = await getPostResult("alice", post.id, async url => url.includes("api.vxtwitter") ? Response.json({ tweetID: "123", user_screen_name: "Alice" }) : new Response(null, { status: 404 }));
  assert.equal(wrong.state, "unavailable");
  assert.equal((await getPostResult("alice", post.id, async () => new Response(null, { status: 404 }))).state, "not-found");
});

test("vxTwitter recovers public profile and latest posts when FxTwitter returns 404", async () => {
  const vx = { id: 123456, screen_name: "Alice", name: "Alice", profile_image_url: "https://pbs.twimg.com/profile_images/avatar.jpg", followers_count: 7, following_count: 3, tweet_count: 20, protected: false };
  const entry = { tweetID: post.id, user_screen_name: "Alice", user_name: "Alice", text: "Recovered post", media_extended: [{ type: "image", url: "https://pbs.twimg.com/media/photo.jpg" }] };
  const fetcher = async url => url.startsWith("https://api.vxtwitter.com/") ? Response.json({ ...vx, ...(url.includes("with_tweets") ? { latest_tweets: [entry, { ...entry, user_screen_name: "Other" }] } : {}) }) : new Response(null, { status: 404 });
  const result = await getProfile("alice", fetcher);
  assert.equal(result.state, "ready");
  assert.equal(result.user.followers, 7);
  const feed = await getTimeline("alice", {}, fetcher);
  assert.equal(feed.sourceProvider, "vxTwitter");
  assert.equal(feed.posts.length, 1);
  assert.equal(feed.nextCursor, null);
  const media = await getTimeline("alice", { tab: "media" }, fetcher);
  assert.equal(media.posts.length, 1);
});

test("vxTwitter profile fallback rejects mismatched authors and respects protected accounts", async () => {
  const fetcher = async url => url.startsWith("https://api.vxtwitter.com/") ? Response.json({ screen_name: "Alice", name: "Alice", protected: true, latest_tweets: [{ tweetID: post.id, user_screen_name: "Alice" }] }) : new Response(null, { status: 404 });
  assert.equal((await getProfile("bob", fetcher)).state, "unavailable");
  assert.equal((await getProfile("alice", fetcher)).user.protected, true);
  assert.equal((await getTimeline("alice", {}, fetcher)).state, "protected");
});
