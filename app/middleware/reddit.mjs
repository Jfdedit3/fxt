import { NextResponse } from "next/server.js";
import { normalizeRedditUrl, validRedditId } from "../reddit-url.mjs";
export function handleRedditAlias(request) {
  if (!/^\/(r\/|comments\/|u\/|gallery\/)/.test(request.nextUrl.pathname) || /^\/comments\/status\/\d+(?:\/|$)/.test(request.nextUrl.pathname)) return null;
  const path = normalizeRedditUrl("https://www.reddit.com" + request.nextUrl.pathname);
  return path ? NextResponse.redirect(new URL(path, request.url)) : null;
}
export function handleRedditDiscord(request, discord) {
  if (!discord) return null;
  const id = /^\/reddit\/comments\/([^/]+)\/?$/.exec(request.nextUrl.pathname)?.[1];
  if (!validRedditId(id)) return null;
  const target = request.nextUrl.clone();
  target.pathname = "/api/reddit-preview";
  target.search = "";
  target.searchParams.set("id", id.toLowerCase());
  return NextResponse.rewrite(target);
}
