import { youtubeStart } from "./app/youtube-time.mjs";
import { channelPath } from "./app/youtube-channel-url.mjs";
import { NextResponse } from "next/server";

export function middleware(request) {
  const pixivAlias = /^\/(?:en\/|fr\/|ja\/)?(artworks|users)\/(\d+)\/?$/.exec(request.nextUrl.pathname);
  if (pixivAlias) return NextResponse.redirect(new URL(`/pixiv/${pixivAlias[1]}/${pixivAlias[2]}`, request.url));
  const legacy = /^\/(c|user)\/([^/]+)(?:\/(videos|shorts|posts|community|about|featured))?\/?$/.exec(request.nextUrl.pathname);
  if (legacy) {
    let path; try { path = channelPath(`${legacy[1]}~${decodeURIComponent(legacy[2])}`, legacy[3] === "community" ? "posts" : legacy[3]); } catch { path = null; }
    if (path) return NextResponse.redirect(new URL(path, request.url));
  }
  const handle = /^\/(@[^/]+)(?:\/(videos|shorts|posts|community))?\/?$/.exec(request.nextUrl.pathname);
  if (handle) {
    const target = request.nextUrl.clone(); target.pathname = `/youtube/channel/${handle[1]}`; target.search = "";
    if (handle[2]) target.searchParams.set("tab", handle[2] === "community" ? "posts" : handle[2]);
    return NextResponse.redirect(target);
  }
  const discord = /Discordbot\//i.test(request.headers.get("user-agent") || "");
  // Shared X media links point to the whole post, not a separate Fxt route.
  const mediaAlias = /^\/([a-zA-Z0-9_]{1,50})\/status\/(\d{1,30})\/(?:photo|video)\/[1-9]\d*\/?$/i.exec(request.nextUrl.pathname);
  const anonymousAlias = /^\/i\/web\/status\/(\d{1,30})(?:\/(?:photo|video)\/[1-9]\d*)?\/?$/i.exec(request.nextUrl.pathname);
  const alias = mediaAlias ? [mediaAlias[1], mediaAlias[2]] : anonymousAlias ? ["i", anonymousAlias[1]] : null;
  if (alias) {
    const target = request.nextUrl.clone();
    target.search = "";
    if (discord) {
      target.pathname = "/api/discord-preview";
      target.searchParams.set("username", alias[0]);
      target.searchParams.set("id", alias[1]);
      return NextResponse.rewrite(target);
    }
    target.pathname = `/${alias[0]}/status/${alias[1]}`;
    return NextResponse.redirect(target);
  }
  if (!discord) return NextResponse.next();
  const pixiv = /^\/pixiv\/artworks\/(\d+)\/?$/.exec(request.nextUrl.pathname);
  if (pixiv) { const target = request.nextUrl.clone(); target.pathname = "/api/pixiv-preview"; target.search = ""; target.searchParams.set("id", pixiv[1]); return NextResponse.rewrite(target); }
  const youtube = /^\/youtube\/(post|watch|shorts)\/([A-Za-z0-9_-]+)\/?$/.exec(request.nextUrl.pathname);
  if (youtube) {
    const target = request.nextUrl.clone(); target.pathname = "/api/youtube-preview"; target.search = "";
    const start = youtubeStart(request.nextUrl);
    if (start && youtube[1] !== "post") target.searchParams.set("t", String(start));
    target.searchParams.set("kind", youtube[1]); target.searchParams.set("id", youtube[2]);
    return NextResponse.rewrite(target);
  }
  const match = /^\/([a-zA-Z0-9_]{1,50})\/status\/(\d{1,30})\/?$/.exec(request.nextUrl.pathname);
  if (!match) return NextResponse.next();
  const target = request.nextUrl.clone();
  target.pathname = "/api/discord-preview";
  target.search = "";
  target.searchParams.set("username", match[1]);
  target.searchParams.set("id", match[2]);
  return NextResponse.rewrite(target);
}

export const config = { matcher: ["/:username/status/:id", "/:username/status/:id/:media/:index", "/i/web/status/:id", "/i/web/status/:id/:media/:index", "/youtube/:kind/:id", "/:handle", "/:handle/:tab", "/c/:name/:tab", "/user/:name/:tab", "/pixiv/artworks/:id", "/:locale/artworks/:id", "/:locale/users/:id"] };
