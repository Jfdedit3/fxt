"use client";
import { useEffect, useState } from "react";
import VideoPlayer from "./VideoPlayer";
import ImageGallery from "./ImageGallery";
import { validRedditId, normalizeRedditUrl } from "./reddit-url.mjs";

function safeMedia(value, video = false) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (!video) return ["i.redd.it", "preview.redd.it", "external-preview.redd.it", "i.redditmedia.com"].includes(url.hostname) ? url.href : null;
    if (url.hostname !== "vxreddit.com" || url.pathname !== "/redditvideo.mp4") return null;
    const validTrack = value => {
      try { const track = new URL(value); return track.protocol === "https:" && track.hostname === "v.redd.it" && !track.username && !track.password && !track.port; }
      catch { return false; }
    };
    return validTrack(url.searchParams.get("video_url")) && (!url.searchParams.has("audio_url") || validTrack(url.searchParams.get("audio_url"))) ? url.href : null;
  } catch { return null; }
}

export default function RedditPublicMedia({ id, original }) {
  const [media, setMedia] = useState(null);
  useEffect(() => {
    if (!validRedditId(id)) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    async function load() {
      try {
        const path = normalizeRedditUrl(original) === "/reddit/comments/" + id.toLowerCase() ? new URL(original).pathname : "/r/all/comments/" + id + "/";
        const response = await fetch("https://vxreddit.com" + path, { signal: controller.signal, credentials: "omit" });
        if (!response.ok) return;
        const html = await response.text();
        if (html.length > 256000) return;
        const doc = new DOMParser().parseFromString(html, "text/html");
        const meta = key => doc.querySelector('meta[property="' + key + '"]')?.getAttribute("content");
        if (normalizeRedditUrl(meta("og:url")) !== "/reddit/comments/" + id.toLowerCase()) return;
        const video = safeMedia(meta("og:video:secure_url") || meta("og:video"), true);
        const poster = safeMedia(meta("og:image"));
        if (!controller.signal.aborted && (video || poster)) setMedia({ video, poster });
      } catch { /* The original link remains available. */ }
      finally { clearTimeout(timeout); }
    }
    load();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [id, original]);
  if (!media) return null;
  return media.video ? <VideoPlayer src={media.video} poster={media.poster} mediaId={"reddit:" + id} preload="metadata" /> :
    <ImageGallery images={[{ url: media.poster }]} username="reddit" />;
}
