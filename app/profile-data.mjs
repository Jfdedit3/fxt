import { localPostUrl, profilePath } from "./post-info.mjs";

import { fetchApi } from "./upstream.mjs";
import { getPostResult } from "./post-data.mjs";
import { normalizeVxPost } from "./vx-post.mjs";
import { normalizeAuthor, normalizePost } from "./post-schema.mjs";

const API_BASE = "https://api.fxtwitter.com";
export const PROFILE_TABS = ["posts", "replies", "media"];

export function validCursor(cursor) {
  return typeof cursor === "string" && cursor.length > 0 && cursor.length <= 2048 && /^[a-zA-Z0-9_+=/-]+$/.test(cursor);
}

const validId = value => typeof value === "string" && /^\d{1,30}$/.test(value);

export function profileOptions(query = {}) {
  return {
    tab: PROFILE_TABS.includes(query.tab) ? query.tab : "posts",
    cursor: validCursor(query.cursor) ? query.cursor : null,
    ...(validId(query.user_id || query.userId) ? { userId: query.user_id || query.userId } : {}),
    ...(validId(query.post_id || query.postId) ? { postId: query.post_id || query.postId } : {})
  };
}

export function timelineUrl(username, options = {}) {
  if (!profilePath(username)) return null;
  const { tab, cursor } = profileOptions(options);
  const url = new URL(`${API_BASE}/2/profile/${username}/${tab === "media" ? "media" : "statuses"}`);
  url.searchParams.set("count", "12");
  if (tab === "replies") url.searchParams.set("with_replies", "true");
  if (cursor) url.searchParams.set("cursor", cursor);
  return url.href;
}

export function profilePageUrl(username, options = {}) {
  const path = profilePath(username);
  if (!path) return null;
  const { tab, cursor, userId, postId } = profileOptions(options);
  const query = new URLSearchParams();
  if (tab !== "posts") query.set("tab", tab);
  if (cursor) query.set("cursor", cursor);
  if (userId) query.set("user_id", userId);
  if (postId) query.set("post_id", postId);
  return query.size ? `${path}?${query}` : path;
}

// Never trust the query string as proof of the profile's identity.
function matchingAuthor(value, username, userId) {
  const author = normalizeAuthor(value);
  if (!author || author.screen_name.toLowerCase() !== username.toLowerCase()) return null;
  if (validId(userId) && author.id != null && String(author.id) !== userId) return null;
  return author;
}

// vxTwitter's public user endpoint has no documented cursor or tab pagination.
async function readVxProfile(username, fetcher, userId, withTweets = false) {
  const result = await fetchApi(`https://api.vxtwitter.com/${encodeURIComponent(username)}${withTweets ? "?with_tweets=true" : ""}`, fetcher);
  if (result.state !== "ready") return { state: result.state, user: null, posts: null };
  const data = result.data;
  const id = typeof data.id === "string" && validId(data.id) ? data.id :
    Number.isSafeInteger(data.id) && data.id > 0 ? String(data.id) : undefined;
  const user = matchingAuthor({
    screen_name: data.screen_name, name: data.name, id,
    avatar_url: data.profile_image_url, description: data.description,
    location: data.location, followers: data.followers_count,
    following: data.following_count, statuses: data.tweet_count,
    joined: data.created_at, protected: data.protected === true
  }, username, userId);
  if (!user) return { state: "unavailable", user: null, posts: null };
  const posts = !user.protected && Array.isArray(data.latest_tweets) ?
    timelinePosts({ results: data.latest_tweets.map(item => normalizeVxPost(item, item?.tweetID)).filter(post => post && matchingAuthor(post.author, username, userId)) }) : null;
  return { state: "ready", user, posts };
}

export async function getProfile(username, fetcher = fetch, userId, postId) {
  if (!profilePath(username)) return { state: "not-found", user: null };
  const states = [];
  const readProfile = async endpoint => {
    const result = await fetchApi(endpoint, fetcher);
    const user = [result.data?.user, result.data?.data?.user, result.data?.data, result.data]
      .map(value => matchingAuthor(value, username, userId)).find(Boolean);
    states.push(result.state === "ready" && !user ? "unavailable" : result.state);
    return result.state === "ready" && user ? { state: "ready", user } : null;
  };
  const primary = await readProfile(`${API_BASE}/2/profile/${username}`);
  if (primary) return primary;
  const endpoints = [`${API_BASE}/${username}`];
  if (validId(userId)) endpoints.unshift(`${API_BASE}/2/profile/id:${userId}`);
  const [secondary, vx] = await Promise.all([Promise.all(endpoints.map(readProfile)).then(results => results.find(Boolean)), readVxProfile(username, fetcher, userId)]);
  if (secondary) return secondary;
  states.push(vx.state);
  if (vx.user) return { state: "ready", user: vx.user };

  // Profile endpoints can all return 404 even while a public status still works.
  // Fetch the referenced post server-side; never accept author data supplied by the URL.
  const [timeline, media, source] = await Promise.all([
    fetchTimeline(username, { userId }, fetcher),
    fetchTimeline(username, { userId, tab: "media" }, fetcher),
    validId(postId) ? getPostResult(username, postId, fetcher) : null
  ]);
  states.push(...timeline.states, ...media.states);
  if (source) states.push(source.state);
  const fromTimeline = [...timelinePosts(timeline.result.data), ...timelinePosts(media.result.data)]
    .map(post => matchingAuthor(post.author, username, userId)).find(Boolean);
  if (fromTimeline) return { state: "ready", user: fromTimeline, partial: true };
  const fromPost = source?.state === "ready" && matchingAuthor(source.post?.author, username, userId);
  if (fromPost) return { state: "ready", user: fromPost, partial: true };
  // An ID or a source post is a hint, not proof of existence. Prefer a retryable
  // error for these ambiguous failures instead of claiming the profile is gone.
  return { state: !validId(userId) && !validId(postId) && states.every(state => state === "not-found") ? "not-found" : "unavailable", user: null };
}

export function timelinePosts(data) {
  if (!Array.isArray(data?.results)) return [];
  const seen = new Set();
  return data.results.flatMap(item => item?.type === "thread" && Array.isArray(item.statuses) ? item.statuses : [item])
    .map(post => normalizePost(post)).filter(post => {
      if (!post || !localPostUrl(post)) return false;
      const key = String(post.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function fetchTimeline(username, options, fetcher) {
  const url = timelineUrl(username, options);
  if (!url) return { result: { state: "unavailable", data: null }, states: ["unavailable"] };
  const primary = await fetchApi(url, fetcher);
  const states = [primary.state];
  let result = primary;
  const valid = value => value.state === "ready" && Array.isArray(value.data?.results);
  if (!valid(primary) && validId(options.userId)) {
    const fallback = new URL(url);
    fallback.pathname = fallback.pathname.replace(`/profile/${username}/`, `/profile/id:${options.userId}/`);
    const alternate = await fetchApi(fallback.href, fetcher);
    states.push(alternate.state);
    result = valid(alternate) ? alternate : { state: "unavailable", data: null };
  }
  return { result, states };
}

async function readTimeline(username, options, fetcher) {
  const { result } = await fetchTimeline(username, options, fetcher);
  // A 404 here can mean an empty timeline, rather than a missing account.
  if (result.state === "not-found") return { state: "empty", posts: [], nextCursor: null, missingSource: true };
  if (result.state !== "ready" || !Array.isArray(result.data?.results)) return { state: "unavailable", posts: [], nextCursor: null };
  const posts = timelinePosts(result.data);
  const bottom = result.data?.cursor?.bottom;
  return {
    state: posts.length ? "ready" : result.data.results.length ? "unavailable" : "empty", posts,
    nextCursor: posts.length && validCursor(bottom) && bottom !== options.cursor ? bottom : null
  };
}

// The media endpoint has its own cursor space. Only fall back on the first
// page of Posts, and send subsequent pagination to the Media tab.
export async function getTimeline(username, options = {}, fetcher = fetch) {
  const { missingSource, ...timeline } = await readTimeline(username, options, fetcher);
  const { tab, cursor, userId } = profileOptions(options);
  if (timeline.state === "ready" || cursor) return timeline;
  if (timeline.state === "unavailable" && tab === "posts") {
    const media = await readTimeline(username, { ...options, tab: "media", cursor: null }, fetcher);
    if (media.state === "ready") return { ...media, sourceTab: "media" };
  }
  if (tab === "replies") return timeline;
  const vx = await readVxProfile(username, fetcher, userId, true);
  if (vx.user?.protected) return { state: "protected", posts: [], nextCursor: null };
  if (!vx.posts) return missingSource && vx.state === "unavailable" ? { state: "unavailable", posts: [], nextCursor: null } : timeline;
  const posts = tab === "media" ? vx.posts.filter(post => post.media?.all?.length) : vx.posts;
  return { state: posts.length ? "ready" : "empty", posts, nextCursor: null, sourceProvider: "vxTwitter" };
}
