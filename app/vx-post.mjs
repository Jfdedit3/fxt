import { safeExternalUrl } from "./post-info.mjs";
import { normalizePost } from "./post-schema.mjs";
import { fetchApi } from "./upstream.mjs";

function mediaItem(item) {
  const url = safeExternalUrl(item?.url);
  if (!url) return null;
  const path = new URL(url).pathname;
  const kind = String(item?.type || "").toLowerCase();
  const type = kind === "gif" || kind === "animated_gif" || path.startsWith("/tweet_video/") ? "gif" :
    kind === "video" || /\.(mp4|webm|m3u8)$/i.test(path) ? "video" :
    kind === "image" || kind === "photo" || /\.(jpg|jpeg|png|webp|gif)$/i.test(path) ? "photo" : null;
  if (!type) return null;
  return { type, url, thumbnail_url: safeExternalUrl(item.thumbnail_url), width: item.size?.width, height: item.size?.height, altText: typeof item.altText === "string" ? item.altText : "" };
}

export function normalizeVxPost(data, id) {
  if (!data || typeof data !== "object" || typeof data.tweetID !== "string" || data.tweetID !== id) return null;
  const detailed = Array.isArray(data.media_extended) ? data.media_extended.map(mediaItem).filter(Boolean) : [];
  const basic = Array.isArray(data.mediaURLs) ? data.mediaURLs.map(url => mediaItem({ url })).filter(Boolean) : [];
  const seen = new Set(detailed.map(item => item.url));
  const all = [...detailed, ...basic.filter(item => !seen.has(item.url))];
  return normalizePost({
    id: data.tweetID, text: data.text, created_at: data.date,
    author: { screen_name: data.user_screen_name, name: data.user_name,
      ...(typeof data.user_id === "string" && /^\d{1,30}$/.test(data.user_id) ? { id: data.user_id } : {}),
      avatar_url: safeExternalUrl(data.user_profile_image_url || data.user_avatar_url) || undefined },
    likes: data.likes, reposts: data.retweets, replies: data.replies, quotes: data.quotes, views: data.views,
    media: { all }
  }, id);
}

export async function getVxPost(username, id, fetcher = fetch) {
  if (!/^[a-zA-Z0-9_]{1,50}$/.test(username) || !/^\d{1,30}$/.test(id)) return { state: "not-found", post: null };
  const result = await fetchApi(`https://api.vxtwitter.com/${encodeURIComponent(username)}/status/${encodeURIComponent(id)}`, fetcher);
  if (result.state !== "ready") return { state: result.state === "not-found" ? "not-found" : "unavailable", post: null };
  const post = normalizeVxPost(result.data, id);
  return post ? { state: "ready", post } : { state: "unavailable", post: null };
}
