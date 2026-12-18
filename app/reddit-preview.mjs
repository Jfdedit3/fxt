import { redditPostPath } from "./reddit-url.mjs";
const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const plain = value => String(value).replace(/\\/g, "\\\\").replace(/([*_`~|[\]<>])/g, "\\$1").replace(/@/g, "@\u200b");
export function redditDescription(item) {
  return [item.subreddit && "r/" + item.subreddit, item.author && "u/" + item.author,
    item.score != null && item.score + " points", item.commentCount != null && item.commentCount + " comments", item.spoiler ? "Spoiler" : item.body].filter(Boolean).join(" · ").slice(0, 300) || "Reddit post";
}
export function redditImages(item) {
  return item.spoiler ? [] : [...new Set((item.images.length ? item.images : [item.poster]).filter(Boolean))];
}
export function redditPreviewHtml(item, origin) {
  const url = origin + redditPostPath(item.id), images = redditImages(item), description = redditDescription(item);
  const meta = (key, value, name = false) => value ? '<meta ' + (name ? "name" : "property") + '="' + key + '" content="' + escape(value) + '">' : "";
  let component = "";
  if (images.length > 1) {
    const payload = { component: { type: 17, accent_color: 16729344, components: [
      { type: 10, content: "**" + plain(item.title.slice(0, 280)) + "**\n" + plain(description) },
      { type: 12, items: images.slice(0, 10).map(url => ({ media: { url } })) },
      { type: 1, components: [{ type: 2, style: 5, label: "View on Reddit", url: item.original }] }
    ] } };
    const json = JSON.stringify(payload).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    if (Buffer.byteLength(json) <= 3000) component = '<script id="discord:component-embed" type="application/json">' + json + '</script>';
  }
  const playable = !item.spoiler && item.source === "public-preview" && item.video && new URL(item.video).hostname === "vxreddit.com" ? item.video : null;
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + escape(item.title) + '</title>' + component +
    meta("og:title", item.title) + meta("og:description", description) + meta("og:url", url) + meta("og:site_name", "Reddit · Fxt") +
    meta("og:type", playable ? "video.other" : "article") + (playable ? meta("og:video", playable) + meta("og:video:secure_url", playable) + meta("og:video:type", "video/mp4") : "") + images.map(image => meta("og:image", image)).join("") + meta("twitter:card", images.length ? "summary_large_image" : "summary", true) +
    meta("twitter:title", item.title, true) + meta("twitter:description", description, true) + meta("twitter:image", images[0], true) +
    '<link rel="canonical" href="' + escape(url) + '"></head><body><a href="' + escape(item.original) + '">' + escape(item.title) + '</a></body></html>';
}
