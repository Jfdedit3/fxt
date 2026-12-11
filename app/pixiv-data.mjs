import { validPixivId, pixivImageSource } from "./pixiv-url.mjs";
import { limitedYouTubeText } from "./youtube-data.mjs";
export function pixivText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?\s*>|<\/(?:p|div)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_whole, key) => { if (key[0] !== "#") return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[key.toLowerCase()]; const code = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1)); return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ""; }).trim().slice(0, 20000);
}
export const phixivStatusId = (id, page = 0, range = 0) => ((BigInt(Math.min(range, 255)) << 56n) | (1n << 48n) | (BigInt(id) << 16n) | BigInt(page)).toString();
export function parsePhixivArtwork(first, last, id) {
  if (String(first?.id) !== id || String(last?.id) !== id || !validPixivId(String(first.account?.id))) return null;
  const raw = (first.media_attachments || []).filter(item => item.type === "image" && pixivImageSource(item.url));
  const tail = (last.media_attachments || []).filter(item => item.type === "image" && pixivImageSource(item.url)).at(-1);
  if (!raw.length || !tail) return null;
  const pattern = new RegExp(`^(.*\\/${id}_p)(\\d+)(_master\\d+\\.(?:jpg|png|webp))$`);
  const head = pattern.exec(raw[0].url), end = pattern.exec(tail.url);
  let urls = raw.map(image => image.url), complete = false;
  if (head && end && head[1] === end[1] && head[3] === end[3] && Number(head[2]) === 0 && Number(end[2]) < 200 && raw.every((image, index) => image.url === `${head[1]}${index}${head[3]}`)) {
    urls = Array.from({ length: Number(end[2]) + 1 }, (_value, index) => `${head[1]}${index}${head[3]}`); complete = true;
  }
  const title = /<strong><a\b[^>]*>([\s\S]*?)<\/a><\/strong>/i.exec(first.content || "")?.[1];
  const tags = [...(first.content || "").matchAll(/#([^<#\n,]+)/g)].map(match => pixivText(match[1]).trim()).filter(Boolean);
  return { id, title: pixivText(title) || "Pixiv artwork", description: pixivText(first.content), authorId: String(first.account.id), author: pixivText(first.account.display_name), avatar: pixivImageSource(first.account.avatar), images: urls.map(url => ({ regular: url, original: url, width: null, height: null })), total: complete ? urls.length : null, complete, tags, sensitive: tags.some(tag => /^R-18/i.test(tag)), created: first.created_at || null, likes: null, bookmarks: null, views: null, animation: false, source: "phixiv" };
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
  const deadline = AbortSignal.timeout(6500);
  const task = (async () => {
    try {
      if (BigInt(id) > 0xffffffffn) return { state: "unavailable", item: null };
      const [first, last] = await Promise.all([readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 0, 2)}`, fetcher, deadline), readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 65535)}`, fetcher, deadline)]);
      if (first.status === 404 && last.status === 404) return { state: "not-found", item: null };
      const item = parsePhixivArtwork(first.data, last.data, id); return { state: item ? "ready" : "unavailable", item };
    } catch { return { state: "unavailable", item: null }; }
  })().then(result => { if (shared && result.item) { if (success.size >= 100 && !success.has(id)) success.delete(success.keys().next().value); success.set(id, { at: Date.now(), result }); } return result; }).finally(() => { if (shared) pending.delete(id); });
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
