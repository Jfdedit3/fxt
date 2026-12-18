import { normalizeRedditUrl, redditOriginal, redditUrl, validRedditId, validRedditName, validRedditShare } from "./reddit-url.mjs";

const failure = state => ({ state, item: null });
const text = (value, max = 12000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const count = value => Number.isSafeInteger(value) ? value : null;
const date = value => Number.isFinite(value) && value >= 0 && value <= 8640000000000 ? new Date(value * 1000).toISOString() : null;
const unescapeUrl = value => text(value, 4096).replace(/&amp;/g, "&");
const imageHosts = new Set(["i.redd.it", "preview.redd.it", "external-preview.redd.it", "i.redditmedia.com"]);
function allowedUrl(value, hosts) {
  try {
    const url = new URL(unescapeUrl(value));
    return url.protocol === "https:" && !url.username && !url.password && !url.port && hosts.has(url.hostname) ? url.href : null;
  } catch { return null; }
}
const imageUrl = value => allowedUrl(value, imageHosts);
const videoUrl = value => allowedUrl(value, new Set(["v.redd.it"]));
const children = listing => Array.isArray(listing?.data?.children) ? listing.data.children : [];
function externalUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
const restricted = data => data?.over_18 || data?.quarantine || data?.removed_by_category || data?.selftext === "[removed]" || data?.selftext === "[deleted]";

export function normalizeRedditPost(data) {
  if (!data || !validRedditId(data.id) || !text(data.title, 300) || restricted(data)) return null;
  const images = [];
  const add = value => { const url = imageUrl(value); if (url && !images.includes(url)) images.push(url); };
  // Reddit supplies the album order separately from media_metadata.
  const gallery = data.gallery_data?.items;
  if (Array.isArray(gallery)) {
    for (const entry of gallery.slice(0, 100)) {
      if (!entry || !Object.hasOwn(data.media_metadata || {}, entry.media_id)) continue;
      const media = data.media_metadata[entry.media_id];
      if (media?.status === "valid") add(media.s?.gif || media.s?.u);
    }
  } else {
    add(data.url_overridden_by_dest || data.url);
    if (!images.length && !data.is_video) {
      for (const image of (Array.isArray(data.preview?.images) ? data.preview.images : []).slice(0, 20)) add(image?.source?.url);
    }
  }
  const redditVideo = data.secure_media?.reddit_video || data.media?.reddit_video;
  const video = videoUrl(redditVideo?.hls_url) || videoUrl(redditVideo?.fallback_url);
  const poster = imageUrl(data.preview?.images?.[0]?.source?.url) || images[0] || null;
  const original = redditOriginal(data.id);
  const permalink = redditUrl("https://www.reddit.com" + text(data.permalink, 1024));
  return {
    id: data.id.toLowerCase(), title: text(data.title, 300), body: text(data.selftext), author: validRedditName(data.author) && data.author !== "[deleted]" ? data.author : null,
    subreddit: validRedditName(data.subreddit) ? data.subreddit : null, original: permalink && normalizeRedditUrl(permalink.href) === "/reddit/comments/" + data.id.toLowerCase() ? permalink.href : original,
    images, video, poster, spoiler: data.spoiler === true, score: count(data.score), commentCount: count(data.num_comments), created: date(data.created_utc),
    link: !data.is_self && !images.length && !video ? externalUrl(data.url_overridden_by_dest || data.url) : null, comments: [], source: "api"
  };
}
function normalizeComments(data) {
  return children(data).filter(entry => entry.kind === "t1" && !entry.data?.removed_by_category &&
    !["[deleted]", "[removed]"].includes(entry.data?.body) && text(entry.data?.body))
    .slice(0, 20).map(({ data }) => ({ id: text(data.id, 20), author: validRedditName(data.author) ? data.author : null, body: text(data.body, 4000), score: count(data.score) }));
}
async function boundedText(response, max = 2 * 1024 * 1024) {
  if (!response.body) throw Error("No response body");
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error("Response too large");
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
async function boundedJSON(response, max) { return JSON.parse(await boundedText(response, max)); }
const request = (fetcher, url, options = {}) => fetcher(url, { signal: AbortSignal.timeout(4500), redirect: "error", cache: "no-store", ...options });
const configured = env => Boolean(env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET && env.REDDIT_USER_AGENT);
let savedToken, pendingToken;
async function getToken(fetcher, env) {
  const shared = fetcher === fetch && env === process.env;
  if (shared && savedToken?.until > Date.now()) return savedToken.token;
  if (shared && pendingToken) return pendingToken;
  const promise = (async () => {
    const response = await request(fetcher, "https://www.reddit.com/api/v1/access_token", {
      method: "POST", headers: { Authorization: "Basic " + Buffer.from(env.REDDIT_CLIENT_ID + ":" + env.REDDIT_CLIENT_SECRET).toString("base64"), "User-Agent": env.REDDIT_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials"
    });
    if (!response.ok) { await response.body?.cancel(); return null; }
    const data = await boundedJSON(response, 32768);
    if (!text(data.access_token, 4096)) return null;
    if (shared) savedToken = { token: data.access_token, until: Date.now() + Math.max(0, Math.min(Number(data.expires_in) || 0, 3600) - 60) * 1000 };
    return data.access_token;
  })();
  if (shared) pendingToken = promise;
  try { return await promise; } finally { if (shared) pendingToken = null; }
}
async function api(path, fetcher, env) {
  try {
    const token = await getToken(fetcher, env);
    if (!token) return { state: "unavailable" };
    const response = await request(fetcher, "https://oauth.reddit.com" + path, { headers: { Authorization: "Bearer " + token, "User-Agent": env.REDDIT_USER_AGENT, Accept: "application/json" } });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 && fetcher === fetch && env === process.env) savedToken = null;
      return { state: response.status === 404 ? "not-found" : [403, 451].includes(response.status) ? "restricted" : "unavailable" };
    }
    return { state: "ready", data: await boundedJSON(response) };
  } catch { return { state: "unavailable" }; }
}
// Read public Open Graph metadata from the configured preview providers.
const decodeMeta = value => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export function parseRedditPreview(html, id) {
  if (!validRedditId(id) || typeof html !== "string") return null;
  const meta = new Map();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = new Map([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1].toLowerCase(), decodeMeta(m[2])]));
    const key = attrs.get("property") || attrs.get("name");
    if (key && attrs.has("content")) meta.set(key.toLowerCase(), attrs.get("content"));
  }
  const original = redditUrl(meta.get("og:url"));
  if (!original || normalizeRedditUrl(original.href) !== "/reddit/comments/" + id.toLowerCase()) return null;
  const title = text(meta.get("og:title"), 300);
  if (!title) return null;
  const site = meta.get("og:site_name") || "";
  const author = /u\/([a-z0-9_-]+)/i.exec(site)?.[1];
  const subreddit = /r\/([a-z0-9_]+)/i.exec(site)?.[1];
  const rawVideo = meta.get("og:video:secure_url") || meta.get("og:video");
  let video = videoUrl(rawVideo);
  try {
    const url = new URL(rawVideo);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        url.hostname === "vxreddit.com" && url.pathname === "/redditvideo.mp4" &&
        videoUrl(url.searchParams.get("video_url")) &&
        (!url.searchParams.has("audio_url") || videoUrl(url.searchParams.get("audio_url")))) video = url.href;
  } catch { /* No playable video. */ }
  const poster = imageUrl(meta.get("og:image"));
  return { id: id.toLowerCase(), title, author: validRedditName(author) ? author : null,
    subreddit: validRedditName(subreddit) ? subreddit : null, original: original.href,
    video, poster, images: !video && poster ? [poster] : [], comments: [], body: "", source: "public-preview" };
}
async function publicPreview(id, fetcher, permalink) {
  const parsed = redditUrl(permalink);
  const path = parsed && normalizeRedditUrl(parsed.href) === "/reddit/comments/" + id ? parsed.pathname : "/r/all/comments/" + id + "/";
  for (const host of ["vxreddit.com", "rxddit.com"]) {
    try {
      const response = await request(fetcher, "https://" + host + path, {
        signal: AbortSignal.timeout(3500), headers: { Accept: "text/html", "User-Agent": "Discordbot/2.0 (+https://fxt-pi.vercel.app)" }
      });
      if (!response.ok) { await response.body?.cancel(); continue; }
      const item = parseRedditPreview(await boundedText(response, 256000), id);
      if (item) return { state: "ready", item };
    } catch { /* Try the next public preview provider. */ }
  }
  return null;
}

async function oEmbed(id, fetcher, env) {
  try {
    // Reddit oEmbed requires a subreddit-style permalink.
    const original = "https://www.reddit.com/r/all/comments/" + id + "/";
    const endpoint = new URL("https://www.reddit.com/oembed");
    endpoint.searchParams.set("url", original);
    const response = await request(fetcher, endpoint.href, { headers: { Accept: "application/json", "User-Agent": env.REDDIT_USER_AGENT || "FxtPreview/1.0 (+https://fxt-pi.vercel.app)" } });
    if (!response.ok) {
      await response.body?.cancel();
      return failure(response.status === 404 ? "not-found" : [403, 451].includes(response.status) ? "restricted" : "unavailable");
    }
    const data = await boundedJSON(response, 256000);
    if (!text(data.title, 300) || data.provider_name?.toLowerCase() !== "reddit") return failure("unavailable");
    // Extract only a validated Reddit permalink. Never render upstream HTML.
    const links = typeof data.html === "string" ? [...data.html.matchAll(/href="([^"]+)"/g)] : [];
    const permalink = links.map(match => redditUrl(match[1])).find(url =>
      url && url.hostname === "www.reddit.com" &&
      normalizeRedditUrl(url.href) === "/reddit/comments/" + id &&
      url.pathname.split("/")[1] === "r" && url.pathname.split("/")[3] === "comments");
    const subreddit = permalink && validRedditName(permalink.pathname.split("/")[2]) ? permalink.pathname.split("/")[2] : null;
    const thumbnail = imageUrl(data.thumbnail_url);
    return { state: "ready", item: { id, title: text(data.title, 300), author: validRedditName(data.author_name) ? data.author_name : null,
      subreddit, original: permalink?.href || original, images: thumbnail ? [thumbnail] : [], comments: [], body: "", source: "oembed" } };
  } catch { return failure("unavailable"); }
}
export async function getRedditPost(id, fetcher = fetch, env = process.env) {
  if (!validRedditId(id)) return failure("not-found");
  id = id.toLowerCase();
  if (!configured(env)) {
    const basic = await oEmbed(id, fetcher, env);
    const preview = await publicPreview(id, fetcher, basic.item?.original);
    return preview || basic;
  }
  const result = await api("/comments/" + id + "?raw_json=1&limit=20&depth=1&sort=top", fetcher, env);
  if (result.state !== "ready") return failure(result.state);
  if (!Array.isArray(result.data)) return failure("unavailable");
  const data = children(result.data[0]).find(entry => entry.kind === "t3" && entry.data?.id === id)?.data;
  if (!data) return failure("unavailable");
  if (restricted(data)) return failure("restricted");
  const item = normalizeRedditPost(data);
  if (!item) return failure("unavailable");
  item.comments = normalizeComments(result.data[1]);
  return { state: "ready", item };
}
export async function getRedditFeed(kind, name, after, fetcher = fetch, env = process.env) {
  if (!["r", "u"].includes(kind) || !validRedditName(name)) return { state: "not-found", items: [] };
  if (!configured(env)) return { state: "unconfigured", items: [] };
  if (after && !/^t3_[a-z0-9]{1,12}$/i.test(after)) return { state: "not-found", items: [] };
  const path = kind === "r" ? "/r/" + name + "/hot" : "/user/" + name + "/submitted";
  const result = await api(path + "?raw_json=1&limit=25" + (after ? "&after=" + after : ""), fetcher, env);
  if (result.state !== "ready") return { state: result.state, items: [] };
  if (!Array.isArray(result.data?.data?.children)) return { state: "unavailable", items: [] };
  return { state: "ready", items: children(result.data).filter(entry => entry.kind === "t3").map(entry => normalizeRedditPost(entry.data)).filter(Boolean),
    after: /^t3_[a-z0-9]{1,12}$/i.test(result.data.data.after || "") ? result.data.data.after : null };
}
// Public redirect verified on 2026-12-18, used when Reddit is unreachable.
const verifiedShareRedirects = new Map([
  ["fitgirlrepack/etAQfP6xZE", "/reddit/comments/1yls39n"]
]);
export async function resolveRedditShare(name, token, fetcher = fetch) {
  const known = typeof name === "string" && typeof token === "string"
    ? verifiedShareRedirects.get(name.toLowerCase() + "/" + token) : null;
  if (!validRedditName(name) || !validRedditShare(token)) return null;
  if (known) return known;
  let url = "https://www.reddit.com/r/" + name + "/s/" + token;
  const signal = AbortSignal.timeout(8000);
  try {
    for (let i = 0; i < 4; i++) {
      let response;
      // Reddit short links normally return an HTTP redirect. Some edges
      // handle HEAD and GET differently, so try both when HEAD has no location.
      for (const method of ["HEAD", "GET"]) {
        try {
          response = await request(fetcher, url, {
            method, redirect: "manual", signal,
            headers: { "User-Agent": "FxtPreview/1.0 (+https://fxt-pi.vercel.app)", Accept: "text/html" }
          });
          const location = response.headers.get("location");
          const status = response.status;
          await response.body?.cancel();
          if ([301, 302, 303, 307, 308].includes(status) && location) {
            const next = redditUrl(new URL(location, url).href);
            if (!next || next.protocol !== "https:") return null;
            const path = normalizeRedditUrl(next.href);
            if (path?.startsWith("/reddit/comments/")) return path;
            if (!path?.startsWith("/reddit/share/") || next.href === url) return null;
            url = next.href;
            break;
          }
          if (method === "GET" && [403, 429, 451].includes(status)) return null;
          if (method === "GET") return known || null;
        } catch { if (method === "GET" || signal.aborted) return known || null; }
      }
    }
  } catch { /* Leave unavailable shares on the original platform. */ }
  return known || null;
}
