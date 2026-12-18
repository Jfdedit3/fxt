const redditHosts = new Set(["reddit.com", "www.reddit.com", "old.reddit.com", "new.reddit.com", "m.reddit.com", "np.reddit.com"]);
export const validRedditId = value => typeof value === "string" && /^[a-z0-9]{1,12}$/i.test(value);
export const validRedditName = value => typeof value === "string" && /^[a-z0-9_-]{1,32}$/i.test(value);
export const validRedditShare = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
export const redditPostPath = id => validRedditId(id) ? "/reddit/comments/" + id.toLowerCase() : null;
export const redditOriginal = id => validRedditId(id) ? "https://www.reddit.com/comments/" + id.toLowerCase() + "/" : null;

export function redditUrl(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : "https://" + value.trim());
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.port &&
      (redditHosts.has(url.hostname) || url.hostname === "redd.it") ? url : null;
  } catch { return null; }
}

export function normalizeRedditUrl(value) {
  const url = redditUrl(value);
  if (!url) return null;
  const path = url.pathname;
  if (url.hostname === "redd.it") return redditPostPath(/^\/([^/]+)\/?$/.exec(path)?.[1]);
  const album = /^\/gallery\/([^/]+)\/?$/.exec(path);
  if (album) return redditPostPath(album[1]);
  const post = /^\/(?:r\/([a-z0-9_]+)\/)?comments\/([a-z0-9]+)(?:\/[^/]+){0,2}\/?$/i.exec(path);
  if (post) return redditPostPath(post[2]);
  const share = /^\/r\/([^/]+)\/s\/([^/]+)\/?$/.exec(path);
  if (share && validRedditName(share[1]) && validRedditShare(share[2])) return "/reddit/share/" + share[1] + "/" + share[2];
  const feed = /^\/(r|u|user)\/([^/]+)\/?$/.exec(path);
  if (feed && validRedditName(feed[2])) return "/reddit/" + (feed[1] === "r" ? "r" : "u") + "/" + feed[2];
  return null;
}
