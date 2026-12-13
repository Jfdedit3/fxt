import { validPixivId, pixivImageSource } from "./pixiv-url.mjs";
import { limitedYouTubeText } from "./youtube-data.mjs";
export function pixivText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?\s*>|<\/(?:p|div)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_whole, key) => { if (key[0] !== "#") return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[key.toLowerCase()]; const code = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1)); return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ""; }).trim().slice(0, 20000);
}
export const phixivStatusId = (id, page = 0, range = 0) => ((BigInt(Math.min(range, 255)) << 56n) | (1n << 48n) | (BigInt(id) << 16n) | BigInt(page)).toString();
const MAX_PAGES = 1000;
function statusMedia(status, id, authorId) {
  if (String(status?.id) !== id || !validPixivId(String(status?.account?.id)) || (authorId && String(status.account.id) !== authorId)) return [];
  return (Array.isArray(status.media_attachments) ? status.media_attachments : []).filter(item => item?.type === "image" && typeof item.url === "string");
}
function attachments(status, id, authorId) {
  return statusMedia(status, id, authorId).map(item => pixivImageSource(item.url)).filter(Boolean);
}
// Page markers are independent of the artwork ID and extension. Pixiv can
// retain an older filename when an artwork is edited; the verified status
// response identifies the artwork, not the filename.
function pageParts(url, id) {
  if (!url) return null;
  try {
    const value = new URL(url);
    const filename = value.pathname.slice(value.pathname.lastIndexOf("/") + 1);
    const match = /_p(\d+)(?=[_.])/i.exec(filename);
    if (!match) return null;
    const index = Number(match[1]);
    if (!Number.isSafeInteger(index) || index < 0) return null;
    const markerEnd = value.pathname.length - filename.length + match.index + 2;
    const prefix = value.origin + value.pathname.slice(0, markerEnd);
    const suffix = value.pathname.slice(markerEnd + match[1].length) + value.search;
    const canonical = filename.startsWith(id + "_p") && /^_(?:master\d+)\.(?:jpe?g|png|webp|gif|avif)$/i.test(suffix);
    return { index, prefix, suffix, canonical };
  } catch { return null; }
}
function lastPageIndex(status, id, authorId) {
  // Read only the page number even if the last attachment cannot be relayed.
  // Never relax the image-source allowlist for a URL returned by a provider.
  const indexes = statusMedia(status, id, authorId).map(item => pageParts(item.url, id)?.index).filter(index => Number.isSafeInteger(index) && index >= 0);
  return indexes.length ? Math.max(...indexes) : null;
}
export function parsePhixivArtwork(first, last, id, extra = [], knownTotal = null) {
  const authorId = String(first?.account?.id);
  const raw = attachments(first, id);
  if (!raw.length) return null;
  if (last && (String(last.id) !== id || String(last.account?.id) !== authorId)) return null;
  const tail = attachments(last, id, authorId).at(-1);
  const head = pageParts(raw[0], id), end = pageParts(tail, id);
  const lastIndex = lastPageIndex(last, id, authorId);
  const total = Number.isSafeInteger(knownTotal) && knownTotal > 0 && knownTotal <= MAX_PAGES ? knownTotal : lastIndex !== null && lastIndex < MAX_PAGES ? lastIndex + 1 : null;
  let urls = [...new Set(raw)], complete = false;
  const indexed = new Map();
  for (const url of [...raw, ...extra, ...(tail ? [tail] : [])]) {
    const safe = pixivImageSource(url), parts = pageParts(safe, id);
    if (safe && parts && parts.index < MAX_PAGES && (!total || parts.index < total)) indexed.set(parts.index, safe);
  }
  if (total && head?.canonical && end?.canonical && head.index === 0 && end.index + 1 === total && head.prefix === end.prefix && head.suffix === end.suffix &&
      raw.every((url, index) => url === head.prefix + index + head.suffix) &&
      [...indexed].every(([index, url]) => url === head.prefix + index + head.suffix)) {
    // Preserve the existing fast path for homogeneous preview URLs.
    urls = Array.from({ length: total }, (_, index) => head.prefix + index + head.suffix);
    complete = true;
  } else if (indexed.size) {
    // Different extensions, image variants or hosts: use only exact URLs from Phixiv.
    urls = [...indexed].sort(([a], [b]) => a - b).map(([, url]) => url);
    complete = total !== null && indexed.size === total && indexed.has(0);
  }
  const title = /<strong><a\b[^>]*>([\s\S]*?)<\/a><\/strong>/i.exec(first.content || "")?.[1];
  const tags = [...(first.content || "").matchAll(/#([^<#\n,]+)/g)].map(match => pixivText(match[1]).trim()).filter(Boolean);
  return { id, title: pixivText(title) || "Pixiv artwork", description: pixivText(first.content), authorId, author: pixivText(first.account.display_name), avatar: pixivImageSource(first.account.avatar), images: urls.map(url => ({ regular: url, original: url, width: null, height: null })), total, complete, tags, sensitive: tags.some(tag => /^R-18/i.test(tag)), created: first.created_at || null, likes: null, bookmarks: null, views: null, animation: false, source: "phixiv" };
}
async function recoverPages(first, last, id, fetcher, deadline, knownTotal = null) {
  const authorId = String(first?.account?.id);
  const lastIndex = lastPageIndex(last, id, authorId);
  const tail = Number.isSafeInteger(knownTotal) && knownTotal > 0 ? { index: knownTotal - 1 } : lastIndex !== null ? { index: lastIndex } : null;
  if (!tail || tail.index >= MAX_PAGES) return [];
  const found = new Map();
  const add = urls => { for (const url of urls) { const parts = pageParts(url, id); if (parts && parts.index <= tail.index) found.set(parts.index, url); } };
  add(attachments(first, id, authorId)); add(attachments(last, id, authorId));
  const read = async (index, range) => {
    if (deadline.aborted) return;
    try {
      const result = await readJson("https://www.phixiv.net/api/v1/statuses/" + phixivStatusId(id, index, range), fetcher, deadline);
      if (result.status === 200) add(attachments(result.data, id, authorId));
    } catch { /* Missing pages remain explicitly incomplete. */ }
  };
  async function batches(indices, range) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(6, indices.length) }, async () => {
      while (next < indices.length && !deadline.aborted) {
        const index = indices[next++];
        if (!found.has(index) || (range && !found.has(Math.min(index + range, tail.index)))) await read(index, range);
      }
    }));
  }
  const groups = Array.from({ length: Math.ceil((tail.index + 1) / 3) }, (_, index) => index * 3);
  await batches(groups, 2);
  // Some providers return only one image even when a range is requested.
  await batches(Array.from({ length: tail.index + 1 }, (_, index) => index).filter(index => !found.has(index)), 0);
  return [...found.values()];
}
// The public Phixiv HTML template contains a link to the activity whose low
// 16 bits encode the clamped zero-based page index, independent of filenames.
export function parsePhixivLastPage(html, id, authorId) {
  if (typeof html !== "string" || !validPixivId(id) || !validPixivId(authorId)) return null;
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const attributes = Object.fromEntries([...match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(value => [value[1].toLowerCase(), value[2] ?? value[3]]));
    if (attributes.type !== "application/activity+json") continue;
    try {
      const url = new URL(attributes.href);
      if (url.protocol !== "https:" || url.hostname !== "www.phixiv.net" || url.port || url.username || url.password) continue;
      const path = /^\/users\/(\d+)\/statuses\/(\d+)$/.exec(url.pathname);
      if (!path || path[1] !== authorId) continue;
      const encoded = BigInt(path[2]);
      if (((encoded >> 16n) & 0xffffffffn).toString() !== id) continue;
      const total = Number(encoded & 65535n) + 1;
      if (total <= MAX_PAGES) return total;
    } catch { /* Invalid metadata is not evidence of a page count. */ }
  }
  return null;
}
async function readPublicLastPage(id, authorId, fetcher, deadline) {
  try {
    const response = await fetcher("https://www.phixiv.net/en/artworks/" + id + "/65536", { headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0" }, redirect: "error", cache: "no-store", signal: deadline });
    if (!response.ok) { await response.body?.cancel(); return null; }
    return parsePhixivLastPage(await limitedYouTubeText(response, 512 * 1024), id, authorId);
  } catch { return null; }
}
async function readJson(url, fetcher, signal) {
  const response = await fetcher(url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }, signal, redirect: "error", cache: "no-store" });
  if (!response.ok) { await response.body?.cancel(); return { status: response.status, data: null }; }
  return { status: 200, data: JSON.parse(await limitedYouTubeText(response, 2 * 1024 * 1024)) };
}
const success = new Map(), pending = new Map();
export async function getPixivArtwork(id, fetcher = fetch) {
  if (!validPixivId(id)) return { state: "not-found", item: null };
  const shared = fetcher === fetch && process.env.FXT_E2E !== "1", saved = success.get(id);
  if (shared && saved && Date.now() - saved.at < 60000) return saved.result;
  if (shared && pending.has(id)) return pending.get(id);
  if (shared && pending.size >= 50) return { state: "unavailable", item: null };
  const deadline = AbortSignal.timeout(12000);
  const task = (async () => {
    try {
      if (BigInt(id) > 0xffffffffn) return { state: "unavailable", item: null };
      const [first, last] = await Promise.all([readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 0, 2)}`, fetcher, deadline), readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 65535)}`, fetcher, deadline)]);
      if (first.status === 404 && last.status === 404) return { state: "not-found", item: null };
      let tail = last.data;
      let item = parsePhixivArtwork(first.data, tail, id);
      if (item && (!item.total || (item.total <= 3 && item.images.length === 3))) {
        // A short status response is not enough to rule out a larger artwork.
        // Confirm using a normal bounded page request and independent public metadata.
        const [probe, htmlTotal] = await Promise.all([
          readJson("https://www.phixiv.net/api/v1/statuses/" + phixivStatusId(id, MAX_PAGES - 1), fetcher, deadline).catch(() => null),
          readPublicLastPage(id, item.authorId, fetcher, deadline)
        ]);
        const candidate = probe?.status === 200 ? parsePhixivArtwork(first.data, probe.data, id) : null;
        if (candidate?.total && candidate.total > (item.total || 0)) { tail = probe.data; item = candidate; }
        if (htmlTotal && htmlTotal > (item.total || 0)) item = parsePhixivArtwork(first.data, tail, id, [], htmlTotal);
      }
      if (item && !item.complete && item.total && item.total > item.images.length) {
        const extra = await recoverPages(first.data, tail, id, fetcher, deadline, item.total);
        item = parsePhixivArtwork(first.data, tail, id, extra, item.total);
      }
      return { state: item ? "ready" : "unavailable", item };
    } catch { return { state: "unavailable", item: null }; }
  })().then(result => { if (shared && result.item?.complete) { if (success.size >= 100 && !success.has(id)) success.delete(success.keys().next().value); success.set(id, { at: Date.now(), result }); } return result; }).finally(() => { if (shared) pending.delete(id); });
  if (shared) pending.set(id, task); return task;
}
export function pixivProfilePath(id, seed) {
  return `/pixiv/users/${id}${validPixivId(seed) ? "?artwork=" + seed : ""}`;
}
export async function getPixivUser(id, seed, fetcher = fetch) {
  if (!validPixivId(id)) return { state: "not-found", user: null };
  if (!validPixivId(seed)) return { state: "unavailable", user: null };
  const { item } = await getPixivArtwork(seed, fetcher);
  if (!item || item.authorId !== id) return { state: "unavailable", user: null };
  return { state: "ready", user: { id, name: item.author || `Pixiv #${id}`, avatar: item.avatar, artwork: item, limited: true } };
}
