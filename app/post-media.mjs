import { safeExternalUrl } from "./post-info.mjs";

export function mediaOf(post) {
  const containers = [
    post?.media,
    post?.extended_entities,
    post?.entities,
    post?.legacy?.extended_entities,
    post?.legacy?.entities
  ].filter(value => value && typeof value === "object");

  const combined = [];
  for (const media of containers) {
    if (Array.isArray(media.all)) combined.push(...media.all);
    if (Array.isArray(media.photos)) combined.push(...media.photos.map(item => ({ ...item, type: item?.type || "photo" })));
    if (Array.isArray(media.videos)) combined.push(...media.videos.map(item => ({ ...item, type: item?.type || "video" })));
    if (Array.isArray(media.media)) combined.push(...media.media);
    if (media.external && typeof media.external === "object") {
      combined.push({ ...media.external, type: media.external.type || "video" });
    }
    if (media.mosaic && typeof media.mosaic === "object") {
      combined.push({ ...media.mosaic, type: media.mosaic.type || "mosaic_photo" });
    }
  }

  const seenUrls = new Set();
  return combined.filter(item => {
    if (!item || typeof item !== "object") return false;
    const url = mediaUrl(item) || item.thumbnail_url || item.thumbnail || "";
    // Prefer the media URL as identity: some API variants reuse the same item ID
    // across attachments, which would otherwise incorrectly hide later images/videos.
    const key = String(url || item.id || "");
    if (!key || seenUrls.has(key)) return false;
    seenUrls.add(key);
    return true;
  });
}

export function mediaUrl(item) {
  const direct = safeExternalUrl(item?.url || item?.media_url_https || item?.media_url);
  const type = String(item?.type || item?.kind || "").toLowerCase();
  if (!type.includes("video") && !["gif", "animated_gif"].includes(type)) return direct;
  if (direct && /\.gif$/i.test(new URL(direct).pathname)) return direct;
  const formats = [...(Array.isArray(item?.formats) ? item.formats : []), ...(Array.isArray(item?.video_info?.variants) ? item.video_info.variants : [])];
  const playable = formats.filter(format => {
    const url = safeExternalUrl(format?.url);
    return url && !["hevc", "h265", "av1"].includes(format.codec) && (/\.(mp4|webm)$/i.test(new URL(url).pathname) || ["video/mp4", "video/webm"].includes(format.content_type) || ["mp4", "webm"].includes(format.container));
  });
  const score = format => ((format.content_type === "video/mp4" || format.container === "mp4" || /\.mp4(?:\?|$)/i.test(format.url)) ? 1e12 : 0) + (Number.isFinite(Number(format.bitrate)) ? Number(format.bitrate) : 0);
  playable.sort((a, b) => score(b) - score(a));
  const hls = formats.find(format => { const url = safeExternalUrl(format?.url); return url && /\.m3u8$/i.test(new URL(url).pathname); });
  return safeExternalUrl(playable[0]?.url) || (direct && /\.(mp4|webm|m3u8)$/i.test(new URL(direct).pathname) ? direct : null) || safeExternalUrl(hls?.url) || direct;
}

export function mediaMimeType(item) {
  const url = mediaUrl(item);
  if (!url) return null;
  const path = new URL(url).pathname;
  if (/\.mp4$/i.test(path)) return "video/mp4";
  if (/\.webm$/i.test(path)) return "video/webm";
  if (/\.m3u8$/i.test(path)) return "application/x-mpegURL";
  const format = item.content_type || item.format;
  return ["video/mp4", "video/webm", "video/ogg"].includes(format) ? format : null;
}

export function isGif(item) {
  const type = String(item?.type || item?.kind || "").toLowerCase();
  return type === "gif" || type === "animated_gif";
}

export function isVideo(item) {
  const type = String(item?.type || item?.kind || "").toLowerCase();
  if (isGif(item)) {
    // X's animated GIFs are normally MP4 videos. Preserve native GIF images
    // when an upstream endpoint explicitly supplies a .gif file instead.
    const url = safeExternalUrl(mediaUrl(item));
    return !url || !/\.gif$/i.test(new URL(url).pathname);
  }
  return type.includes("video");
}

export function thumbnailUrl(item) {
  const legacy = safeExternalUrl(item?.media_url_https || item?.media_url);
  const legacyPoster = legacy && /\.(jpg|jpeg|png|webp|gif)$/i.test(new URL(legacy).pathname) ? legacy : null;
  return item?.thumbnail_url || item?.thumbnail || item?.preview_url || (isVideo(item) ? legacyPoster : mediaUrl(item));
}

function firstImage(post) {
  for (const item of mediaOf(post)) {
    const image = thumbnailUrl(item);
    if (image) return image;
  }
  return null;
}

export function previewImage(post) {
  // Chat clients may display only one image: use the upstream collage for albums.
  const photos = mediaOf(post).filter(item =>
    !isVideo(item) && safeExternalUrl(mediaUrl(item))
  );
  if (photos.length > 1) {
    const formats = post?.media?.mosaic?.formats;
    const mosaic = safeExternalUrl(formats?.jpeg) || safeExternalUrl(formats?.webp);
    if (mosaic) return mosaic;
  }
  return safeExternalUrl(firstImage(post));
}

export function previewVideo(post) {
  const item = mediaOf(post).find(media => isVideo(media) && safeExternalUrl(mediaUrl(media)) && mediaMimeType(media));
  if (!item) return null;
  const dimension = (value, fallback) => Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 16384 ? Number(value) : fallback;
  return {
    url: safeExternalUrl(mediaUrl(item)),
    type: mediaMimeType(item),
    width: dimension(item.width, 640), height: dimension(item.height, 360),
    poster: safeExternalUrl(thumbnailUrl(item)), gif: isGif(item)
  };
}

export function videoPlaybackUrl(value) {
  const safeUrl = safeExternalUrl(value);
  if (!safeUrl) return null;
  try {
    const url = new URL(safeUrl);
    // X video URLs often need byte-range requests for seeking and reliable playback.
    // Proxy only the known video host; other providers remain direct links.
    if (url.protocol === "https:" && url.hostname.toLowerCase() === "video.twimg.com" && /\.(mp4|webm)$/i.test(url.pathname)) {
      return `/api/video?url=${encodeURIComponent(url.href)}`;
    }
  } catch { /* Fall back to the default URL. */ }
  return safeUrl;
}

export function videoDownloadUrl(value, filename = "fxt-video.mp4") {
  const safeUrl = safeExternalUrl(value);
  if (!safeUrl) return null;
  const url = new URL(safeUrl);
  if (url.protocol !== "https:" || url.hostname !== "video.twimg.com" || !/\.mp4$/i.test(url.pathname)) return null;
  const name = /^[a-zA-Z0-9_-]{1,100}\.mp4$/.test(filename) ? filename : "fxt-video.mp4";
  const query = new URLSearchParams({ url: url.href, download: "1", filename: name });
  return `/api/video?${query}`;
}

export function gifDownloadUrl(value, filename = "fxt-animation.gif") {
  const safe = safeExternalUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  if (url.protocol !== "https:" || url.hostname !== "video.twimg.com" || !/^\/tweet_video\/[a-zA-Z0-9_-]+\.mp4$/.test(url.pathname)) return null;
  const name = /^[a-zA-Z0-9_-]{1,100}\.gif$/.test(filename) ? filename : "fxt-animation.gif";
  return `/api/gif?${new URLSearchParams({ url: safe, filename: name })}`;
}


export function videoVariants(item) {
  const values = [...(Array.isArray(item?.formats) ? item.formats : []), ...(Array.isArray(item?.video_info?.variants) ? item.video_info.variants : []), { url: mediaUrl(item), width: item?.width, height: item?.height }];
  const seen = new Set();
  return values.flatMap(format => {
    const url = safeExternalUrl(format?.url);
    if (!url || !/\.(mp4|webm|m3u8)$/i.test(new URL(url).pathname) || ["hevc", "h265", "av1"].includes(format.codec)) return [];
    const src = videoPlaybackUrl(url);
    if (seen.has(src)) return [];
    seen.add(src);
    const dims = new URL(url).pathname.match(/\/(\d{2,5})x(\d{2,5})\//);
    const height = Number(format.height || dims?.[2]), bitrate = Number(format.bitrate);
    const label = height > 0 ? height + "p" : bitrate > 0 ? Math.round(bitrate / 1000) + " kb/s" : /\.m3u8$/i.test(new URL(url).pathname) ? "HLS" : new URL(url).pathname.split(".").pop().toUpperCase();
    return [{ src, label, ...(bitrate > 0 ? { bitrate } : {}) }];
  });
}
