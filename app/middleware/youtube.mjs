import { youtubeStart } from "../youtube-time.mjs";
import { channelPath } from "../youtube-channel-url.mjs";
import { NextResponse } from "next/server.js";

/**
 * YouTube route handling for middleware.
 * - Legacy /c/:name/:tab, /user/:name/:tab aliases → /youtube/channel/c~name/:tab
 * - /@handle alias → /youtube/channel/@handle
 * - Discordbot rewrite → /api/youtube-preview
 */

export function handleYoutubeLegacy(request) {
  const legacy = /^\/(c|user)\/([^/]+)(?:\/(videos|shorts|posts|community|about|featured))?\/?$/.exec(request.nextUrl.pathname);
  if (!legacy) return null;
  let path;
  try {
    path = channelPath(`${legacy[1]}~${decodeURIComponent(legacy[2])}`, legacy[3] === "community" ? "posts" : legacy[3]);
  } catch { path = null; }
  if (!path) return null;
  const target = request.nextUrl.clone();
  target.pathname = path;
  target.search = "";
  return NextResponse.redirect(target);
}

export function handleYoutubeHandle(request) {
  const handle = /^\/(@[^/]+)(?:\/(videos|shorts|posts|community))?\/?$/.exec(request.nextUrl.pathname);
  if (!handle) return null;
  const target = request.nextUrl.clone();
  target.pathname = `/youtube/channel/${handle[1]}`;
  target.search = "";
  if (handle[2]) target.searchParams.set("tab", handle[2] === "community" ? "posts" : handle[2]);
  return NextResponse.redirect(target);
}

export function handleYoutubeDiscord(request, discord) {
  if (!discord) return null;
  const youtube = /^\/youtube\/(post|watch|shorts)\/([A-Za-z0-9_-]+)\/?$/.exec(request.nextUrl.pathname);
  if (!youtube) return null;
  const target = request.nextUrl.clone();
  target.pathname = "/api/youtube-preview";
  target.search = "";
  const start = youtubeStart(request.nextUrl);
  if (start && youtube[1] !== "post") target.searchParams.set("t", String(start));
  target.searchParams.set("kind", youtube[1]);
  target.searchParams.set("id", youtube[2]);
  return NextResponse.rewrite(target);
}
