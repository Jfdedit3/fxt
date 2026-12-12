import test from "node:test";
import assert from "node:assert/strict";
import { profileAvatarUrl, profilePath } from "../app/post-info.mjs";
import { getProfile, getTimeline, profileOptions, profilePageUrl, timelinePosts, timelineUrl } from "../app/profile-data.mjs";

const post = (id, handle = "alice") => ({ type: "status", id, author: { screen_name: handle }, text: "Post" });

test("profile photos use a larger supported Twitter image size", () => {
  assert.equal(profileAvatarUrl("https://pbs.twimg.com/profile_images/123/photo_normal.jpg"), "https://pbs.twimg.com/profile_images/123/photo_400x400.jpg");
  assert.equal(profileAvatarUrl("https://example.com/photo_normal.jpg"), "https://example.com/photo_normal.jpg");
  assert.equal(profileAvatarUrl("javascript:alert(1)"), null);
});

test("profile routes reject unsafe names and preserve safe pagination", () => {
  assert.equal(profilePath("alice_1"), "/alice_1");
  for (const handle of ["//evil.test", "../api", "alice?tab=media", "@alice", "", null]) assert.equal(profilePath(handle), null);
  assert.deepEqual(profileOptions({ tab: ["media"], cursor: "bad cursor" }), { tab: "posts", cursor: null });
  const cursor = "abc+def/ghi=";
  const url = new URL(timelineUrl("alice", { tab: "replies", cursor }));
  assert.equal(url.pathname, "/2/profile/alice/statuses");
  assert.equal(url.searchParams.get("cursor"), cursor);
  assert.equal(url.searchParams.get("with_replies"), "true");
  assert.equal(new URL(timelineUrl("alice", { tab: "media" })).pathname, "/2/profile/alice/media");
  assert.equal(profilePageUrl("alice", { tab: "media", cursor }), "/alice?tab=media&cursor=abc%2Bdef%2Fghi%3D");
  assert.equal(profilePageUrl("alice", { tab: "posts" }), "/alice");
  assert.equal(timelineUrl("../evil"), null);
});

test("profile fetch distinguishes not found, outage and malformed accounts", async () => {
  let called = false;
  const invalid = await getProfile("../evil", async () => { called = true; });
  assert.equal(invalid.state, "not-found"); assert.equal(called, false);
  const profile = await getProfile("Alice", async (url, options) => {
    assert.equal(url, "https://api.fxtwitter.com/2/profile/Alice");
    assert.ok(options.signal); assert.equal(options.cache, "no-store"); assert.equal(options.next, undefined);
    return Response.json({ code: 200, user: { screen_name: "alice", name: "Alice" } });
  });
  assert.equal(profile.state, "ready");
  assert.equal((await getProfile("alice", async () => new Response(null, { status: 404 }))).state, "not-found");
  assert.equal((await getProfile("alice", async () => { throw Error("timeout"); })).state, "unavailable");
  assert.equal((await getProfile("alice", async () => Response.json({ user: { screen_name: "someone_else" } }))).state, "unavailable");
});

test("timelines flatten threads, deduplicate and keep repost authors intact", () => {
  const posts = timelinePosts({ results: [post("1"), { type: "thread", statuses: [post("1"), post("2", "bob")] }, { type: "tombstone", id: "3" }, { id: "bad", author: { screen_name: "alice" } }] });
  assert.deepEqual(posts.map(p => p.id), ["1", "2"]);
  assert.equal(posts[1].author.screen_name, "bob");
});

test("timeline pagination stops on repeated cursors and distinguishes empty from failure", async () => {
  const ready = await getTimeline("alice", {}, async () => Response.json({ code: 200, results: [post("1")], cursor: { bottom: "next==" } }));
  assert.equal(ready.state, "ready"); assert.equal(ready.nextCursor, "next==");
  const same = await getTimeline("alice", { cursor: "next==" }, async () => Response.json({ results: [post("1")], cursor: { bottom: "next==" } }));
  assert.equal(same.nextCursor, null);
  assert.equal((await getTimeline("alice", {}, async () => new Response(null, { status: 404 }))).state, "empty");
  assert.equal((await getTimeline("alice", {}, async () => new Response(null, { status: 500 }))).state, "unavailable");
  assert.equal((await getTimeline("alice", {}, async () => Response.json({ error: "upstream error" }))).state, "unavailable");
  assert.equal((await getTimeline("alice", {}, async () => new Response(null, { status: 204 }))).state, "empty");
});

test("profile recovers a matching author from a public source post when every profile endpoint returns 404", async () => {
  const seen = [];
  const fetcher = async url => {
    seen.push(url);
    if (url.endsWith("/2/status/42")) return Response.json({ status: { ...post("42"), author: { screen_name: "alice", id: "123", name: "Alice" } } });
    return new Response(null, { status: 404 });
  };
  const result = await getProfile("alice", fetcher, "123", "42");
  assert.equal(result.state, "ready");
  assert.equal(result.partial, true);
  assert.equal(result.user.id, "123");
  assert.ok(seen.some(url => url.includes("/2/profile/id:123/statuses")));
  assert.equal(profilePageUrl("alice", { userId: "123", postId: "42", tab: "media" }), "/alice?tab=media&user_id=123&post_id=42");
  assert.deepEqual(profileOptions({ user_id: ["123"], post_id: "bad" }), { tab: "posts", cursor: null });
});

test("profile fallback refuses a post by a different author or mismatched account id", async () => {
  for (const author of [{ screen_name: "bob", id: "123" }, { screen_name: "alice", id: "456" }]) {
    const result = await getProfile("alice", async url => url.endsWith("/2/status/42") ? Response.json({ status: { id: "42", author } }) : new Response(null, { status: 404 }), "123", "42");
    assert.equal(result.state, "unavailable");
    assert.equal(result.user, null);
  }
  assert.equal((await getProfile("alice", async () => new Response(null, { status: 404 }), "123")).state, "unavailable");
});

test("profile and feed recover from numeric-id timeline and preserve pagination", async () => {
  const fetcher = async url => url.includes("/2/profile/id:123/statuses") ? Response.json({ results: [{ ...post("42"), author: { screen_name: "alice", id: "123" } }], cursor: { bottom: "next==" } }) : new Response(null, { status: 404 });
  const result = await getProfile("alice", fetcher, "123");
  assert.equal(result.state, "ready");
  assert.equal(result.user.id, "123");
  const timeline = await getTimeline("alice", { userId: "123" }, fetcher);
  assert.equal(timeline.state, "ready");
  assert.equal(timeline.nextCursor, "next==");
  assert.equal((await getTimeline("alice", { userId: "123" }, async () => new Response(null, { status: 404 }))).state, "unavailable");
});

test("a broken posts endpoint falls back to media with its own pagination", async () => {
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    return new URL(url).pathname.endsWith("/media") ? Response.json({ code: 200, results: [post("42")], cursor: { bottom: "mediaNext==" } }) : new Response(null, { status: 500 });
  };
  const timeline = await getTimeline("alice", { userId: "123" }, fetcher);
  assert.equal(timeline.state, "ready");
  assert.equal(timeline.sourceTab, "media");
  assert.equal(timeline.posts[0].id, "42");
  assert.equal(timeline.nextCursor, "mediaNext==");
  assert.ok(calls.some(url => url.includes("/id:123/statuses")));
  calls.length = 0;
  assert.equal((await getTimeline("alice", { tab: "replies" }, fetcher)).state, "unavailable");
  assert.equal((await getTimeline("alice", { cursor: "postsNext==" }, fetcher)).state, "unavailable");
  assert.ok(calls.every(url => !new URL(url).pathname.endsWith("/media")));
});

test("profile identity can be recovered from media when profile and posts fail", async () => {
  const result = await getProfile("alice", async url => new URL(url).pathname.endsWith("/media") ?
    Response.json({ code: 200, results: [post("42")] }) : new Response(null, { status: 500 }));
  assert.equal(result.state, "ready");
  assert.equal(result.user.screen_name, "alice");
  assert.equal(result.partial, true);
});


test("a confirmed empty timeline remains empty during a vxTwitter outage, but a 404 is ambiguous", async () => {
  const withStatus = status => async url => new URL(url).hostname === "api.vxtwitter.com" ? new Response(null, { status: 503 }) : new Response(null, { status });
  assert.equal((await getTimeline("alice", {}, withStatus(204))).state, "empty");
  assert.equal((await getTimeline("alice", {}, withStatus(404))).state, "unavailable");
});
