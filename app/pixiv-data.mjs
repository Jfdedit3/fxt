import { validPixivId, pixivImageSource } from "./pixiv-url.mjs";
import { limitedYouTubeText } from "./youtube-data.mjs";
export function pixivText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?\s*>|<\/(?:p|div)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_whole, key) => { if (key[0] !== "#") return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[key.toLowerCase()]; const code = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1)); return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ""; }).trim().slice(0, 20000);
}
const count = value => value !== null && value !== undefined && value !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
export function parsePixivArtwork(body, pages, id) {
  if (String(body?.illustId || body?.id) !== id || !validPixivId(String(body.userId)) || !Array.isArray(pages)) return null;
  const images = pages.slice(0, 200).map(page => ({ regular: pixivImageSource(page.urls?.regular || page.urls?.original), original: pixivImageSource(page.urls?.original || page.urls?.regular), width: count(page.width), height: count(page.height) })).filter(image => image.regular && image.original);
  if (!images.length) return null;
  const tags = (Array.isArray(body.tags?.tags) ? body.tags.tags : []).map(tag => tag?.tag).filter(tag => typeof tag === "string").slice(0, 100);
  return { id, title: pixivText(body.illustTitle || body.title), description: pixivText(body.description), authorId: String(body.userId), author: pixivText(body.userName), avatar: pixivImageSource(body.userImageUrl), images, total: count(body.pageCount) || images.length, complete: images.length === Number(body.pageCount || images.length), tags, sensitive: Number(body.xRestrict) > 0 || tags.some(tag => /^R-18/i.test(tag)), created: typeof body.createDate === "string" ? body.createDate : null, likes: count(body.likeCount), bookmarks: count(body.bookmarkCount), views: count(body.viewCount), animation: Number(body.illustType) === 2, illustrationType: Number(body.illustType), source: "pixiv" };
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
  const user = /^https:\/\/www\.pixiv\.net\/ajax\/user\/(\d+)(?:[/?]|$)/.exec(url);
  const referer = user ? `https://www.pixiv.net/users/${user[1]}` : "https://www.pixiv.net/";
  const response = await fetcher(url, { headers: { Accept: "application/json", Referer: referer, "User-Agent": "Mozilla/5.0" }, signal, redirect: "error", cache: "no-store" });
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
      const signal = AbortSignal.any([deadline, AbortSignal.timeout(1800)]);
      const [detail, pages] = await Promise.all([readJson(`https://www.pixiv.net/ajax/illust/${id}?lang=en`, fetcher, signal), readJson(`https://www.pixiv.net/ajax/illust/${id}/pages?lang=en`, fetcher, signal)]);
      if (detail.status === 404) return { state: "not-found", item: null };
      const item = !detail.data?.error && !pages.data?.error && parsePixivArtwork(detail.data?.body, pages.data?.body, id);
      if (item) return { state: "ready", item };
    } catch { /* Public Phixiv metadata is an anonymous fallback, never an account session. */ }
    try {
      if (BigInt(id) > 0xffffffffn) return { state: "unavailable", item: null };
      const [first, last] = await Promise.all([readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 0, 2)}`, fetcher, deadline), readJson(`https://www.phixiv.net/api/v1/statuses/${phixivStatusId(id, 65535)}`, fetcher, deadline)]);
      if (first.status === 404 && last.status === 404) return { state: "not-found", item: null };
      const item = parsePhixivArtwork(first.data, last.data, id); return { state: item ? "ready" : "unavailable", item };
    } catch { return { state: "unavailable", item: null }; }
  })().then(result => { if (shared && result.item) { if (success.size >= 100 && !success.has(id)) success.delete(success.keys().next().value); success.set(id, { at: Date.now(), result }); } return result; }).finally(() => { if (shared) pending.delete(id); });
  if (shared) pending.set(id, task); return task;
}
const PAGE_SIZE = 24;
const record = value => value && typeof value === "object" && !Array.isArray(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const safeLink = value => {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};
export function pixivProfileOptions(query = {}) {
  const tab = ["all", "illustrations", "manga", "series"].includes(query.tab) ? query.tab : "all";
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  return { tab, page };
}
export function pixivProfilePath(id, seed, options = {}) {
  const query = new URLSearchParams();
  if (validPixivId(seed)) query.set("artwork", seed);
  if (["illustrations", "manga", "series"].includes(options.tab)) query.set("tab", options.tab);
  if (Number.isSafeInteger(options.page) && options.page > 1 && options.page <= 99999) query.set("page", String(options.page));
  return `/pixiv/users/${id}${query.size ? "?" + query : ""}`;
}
function artworkMap(body) {
  if (!record(body)) return null;
  const validGroup = key => own(body, key) && (record(body[key]) || (Array.isArray(body[key]) && body[key].length === 0) || body[key] === null);
  const groups = [["illusts", "illustrations"], ["manga", "manga"]].filter(([key]) => validGroup(key));
  if (!groups.length) return null;
  const works = new Map();
  for (const [key, type] of groups) {
    for (const [id, info] of Object.entries(body[key] || {})) if (validPixivId(id)) works.set(id, { id, type, info });
  }
  return { works, complete: groups.length === 2 };
}
export function pixivSeries(body, userId) {
  const rows = Array.isArray(body?.mangaSeries) ? body.mangaSeries : [];
  const found = new Map();
  for (const row of rows) {
    if (!record(row) || !validPixivId(String(row.id)) || String(row.userId) !== userId) continue;
    const id = String(row.id), title = pixivText(row.title);
    if (!title) continue;
    const sensitive = body.shouldShowSensitiveNotice === true || Number(row.xRestrict) > 0 || Number(row.coverImageSl) >= 4;
    found.set(id, { id, title, thumbnail: sensitive ? null : pixivImageSource(row.url), chapters: count(row.total), sensitive,
      updated: typeof row.updateDate === "string" ? row.updateDate : null });
  }
  return [...found.values()].sort((a,b) => (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0) || Number(b.id) - Number(a.id));
}
function mergeWorks(target, incoming) {
  for (const [id, entry] of incoming) {
    const current = target.get(id);
    if (!current) target.set(id, entry);
    else if (!current.info && entry.info) target.set(id, { ...current, info: entry.info });
  }
}
// Pixiv's ordinary public artwork detail can include userIllusts, a list of
// the same artist's other works. Treat it as partial, never as a full catalogue.
function publicAuthorWorks(body, seed, userId) {
  const works = new Map();
  if (!record(body) || String(body.illustId || body.id) !== seed || String(body.userId) !== userId || !record(body.userIllusts)) return works;
  for (const [id, info] of Object.entries(body.userIllusts)) {
    if (!validPixivId(id)) continue;
    if (record(info) && (info.userId != null && String(info.userId) !== userId || info.id != null && String(info.id) !== id)) continue;
    const type = record(info) && info.illustType != null ? (Number(info.illustType) === 1 ? "manga" : "illustrations") : "unknown";
    works.set(id, { id, type, info });
  }
  return works;
}
function workCard(id, type, value, userId) {
  const empty = { id, type, title: "", thumbnail: null, pages: null, animation: false, sensitive: false, details: false };
  if (!record(value) || String(value.id ?? value.illustId) !== id || String(value.userId) !== userId) return empty;
  const tags = Array.isArray(value.tags) ? value.tags : [];
  const restricted = Number(value.xRestrict) > 0 || tags.some(tag => typeof tag === "string" && /^R-18/i.test(tag));
  return { ...empty, type: value.illustType != null ? (Number(value.illustType) === 1 ? "manga" : "illustrations") : type, title: pixivText(value.title || value.illustTitle), thumbnail: pixivImageSource(value.url || value.urls?.small || value.urls?.regular), pages: count(value.pageCount), animation: Number(value.illustType) === 2, sensitive: restricted, details: true };
}
function seedCard(item) {
  return { id: item.id, type: item.illustrationType === 1 ? "manga" : "illustrations", title: item.title, thumbnail: item.images[0]?.regular || null, pages: item.total, sensitive: item.sensitive, animation: item.animation, details: true };
}
async function optionalRead(url, fetcher, deadline, ms = 3000) {
  try { return await readJson(url, fetcher, AbortSignal.any([deadline, AbortSignal.timeout(ms)])); }
  catch { return { status: 0, data: null }; }
}
const bodyOf = result => result?.status === 200 && result.data?.error === false ? result.data.body : null;
export async function getPixivUser(id, seed, fetcher = fetch, options = {}) {
  if (!validPixivId(id)) return { state: "not-found", user: null };
  const tab = ["all", "illustrations", "manga", "series"].includes(options.tab) ? options.tab : "all";
  const page = Number.isSafeInteger(options.page) && options.page >= 1 && options.page <= 99999 ? options.page : 1;
  const deadline = AbortSignal.timeout(14000);
  const base = `https://www.pixiv.net/ajax/user/${id}`;
  const [profile, listing] = await Promise.all([
    optionalRead(`${base}?full=1&lang=en`, fetcher, deadline),
    optionalRead(`${base}/profile/all?lang=en`, fetcher, deadline, 5000)
  ]);
  if (profile.status === 404) return { state: "not-found", user: null };
  const body = bodyOf(profile);
  const identity = record(body) && String(body.userId) === id && pixivText(body.name) ? body : null;
  const listingBody = bodyOf(listing);
  const all = artworkMap(listingBody);
  const works = all?.works || new Map();
  let sensitiveNotice = listingBody?.shouldShowSensitiveNotice === true || identity?.shouldShowSensitiveNotice === true;
  let series = pixivSeries(listingBody, id);
  let limited = !all?.complete || sensitiveNotice;
  if (!works.size || limited || (validPixivId(seed) && !works.has(seed))) {
    // All/top are independent public endpoints. A missing category or a
    // partial response must not erase the other valid category.
    const top = await optionalRead(`${base}/profile/top?lang=en`, fetcher, deadline, 4000);
    const topBody = bodyOf(top);
    const topWorks = artworkMap(topBody);
    sensitiveNotice ||= topBody?.shouldShowSensitiveNotice === true;
    const mergedSeries = new Map(series.map(item => [item.id, item]));
    for (const item of pixivSeries(topBody, id)) if (!mergedSeries.has(item.id)) mergedSeries.set(item.id, item);
    series = [...mergedSeries.values()].sort((a,b) => (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0) || Number(b.id) - Number(a.id));
    if (sensitiveNotice) limited = true;
    if (topWorks?.works.size) {
      const previous = works.size;
      mergeWorks(works, topWorks.works);
      if (works.size !== previous) limited = true;
    }
  }
  let source = null;
  if (validPixivId(seed) && (!identity || !works.size || limited || !works.has(seed))) {
    // Use only the normal anonymous Pixiv detail response for additional IDs.
    // No cookies, private API, login impersonation or guessed artwork IDs.
    const [detail, result] = await Promise.all([
      optionalRead(`https://www.pixiv.net/ajax/illust/${seed}?lang=en`, fetcher, deadline, 3500),
      !identity || !works.has(seed) ? getPixivArtwork(seed, (url, opts) => fetcher(url, { ...opts, signal: AbortSignal.any([deadline, opts.signal]) })) : null
    ]);
    const related = publicAuthorWorks(bodyOf(detail), seed, id);
    if (related.size) {
      const previous = works.size;
      mergeWorks(works, related);
      if (works.size !== previous) limited = true;
    }
    if (result?.item?.authorId === id) source = result.item;
    if (source) {
      const card = seedCard(source);
      if (!works.has(seed)) limited = true;
      const previous = works.get(seed);
      works.set(seed, { ...previous, id: seed, type: card.type, seed: card });
    }
  }
  if (!identity && !source) return { state: "unavailable", user: null };
  const entries = [...works.values()].sort((a,b) => Number(b.id) - Number(a.id));
  if (sensitiveNotice) series = series.map(item => ({ ...item, sensitive: true, thumbnail: null }));
  const filtered = entries.filter(entry => tab === "all" || entry.type === tab);
  const total = tab === "series" ? series.length : filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = tab === "series" ? [] : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const visibleSeries = tab === "series" ? series.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE) : [];
  const missing = visible.filter(entry => !entry.seed && !workCard(entry.id, entry.type, entry.info, id).details);
  let details = {};
  if (missing.length) {
    const query = new URLSearchParams({ work_category: "illustManga", is_first_page: currentPage === 1 ? "1" : "0", lang: "en" });
    for (const entry of missing) query.append("ids[]", entry.id);
    const result = await optionalRead(`${base}/profile/illusts?${query}`, fetcher, deadline);
    if (record(bodyOf(result)?.works)) details = bodyOf(result).works;
  }
  const cards = visible.map(entry => entry.seed || workCard(entry.id, entry.type, details[entry.id] || entry.info, id));
  const links = [];
  const addLink = (label, value) => {
    const url = safeLink(value);
    if (url && !links.some(link => link.url === url) && links.length < 10) links.push({ label, url });
  };
  if (identity) {
    addLink("Website", typeof identity.webpage === "string" ? identity.webpage : identity.webpage?.url);
    if (record(identity.social)) for (const [label, value] of Object.entries(identity.social)) addLink(label, typeof value === "string" ? value : value?.url);
  }
  return { state: "ready", user: {
    id, name: identity ? pixivText(identity.name) : source.author,
    bio: identity ? pixivText(identity.commentHtml || identity.comment) : "",
    avatar: identity ? pixivImageSource(identity.imageBig || identity.image) : source.avatar,
    banner: identity ? pixivImageSource(identity.background?.url || identity.backgroundUrl || identity.backgroundImageUrl) : null,
    following: count(identity?.following), followers: count(identity?.followers ?? identity?.followerCount),
    links, artworks: visible.map(entry => entry.id), cards, series: visibleSeries, sensitiveNotice, limited: limited || !identity,
    detailsLimited: cards.some(card => !card.details), tab, page: currentPage, pageCount,
    counts: { all: entries.length, illustrations: entries.filter(entry => entry.type === "illustrations").length, manga: entries.filter(entry => entry.type === "manga").length, series: series.length }
  } };
}
