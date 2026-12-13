import { NextResponse } from "next/server.js";

/**
 * X/Twitter route handling for middleware.
 * - Media alias (/username/status/id/photo/N) → /username/status/id
 * - Anonymous alias (/i/web/status/id) → /i/status/id
 * - Discordbot rewrite → /api/discord-preview
 */

export function handleXMediaAlias(request, discord) {
  const mediaAlias = /^\/([a-zA-Z0-9_]{1,50})\/status\/(\d{1,30})\/(?:photo|video)\/[1-9]\d*\/?$/i.exec(request.nextUrl.pathname);
  const anonymousAlias = /^\/i\/web\/status\/(\d{1,30})(?:\/(?:photo|video)\/[1-9]\d*)?\/?$/i.exec(request.nextUrl.pathname);
  const alias = mediaAlias ? [mediaAlias[1], mediaAlias[2]] : anonymousAlias ? ["i", anonymousAlias[1]] : null;
  if (!alias) return null;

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

export function handleXStatusDiscord(request, discord) {
  if (!discord) return null;
  const match = /^\/([a-zA-Z0-9_]{1,50})\/status\/(\d{1,30})\/?$/.exec(request.nextUrl.pathname);
  if (!match) return null;
  const target = request.nextUrl.clone();
  target.pathname = "/api/discord-preview";
  target.search = "";
  target.searchParams.set("username", match[1]);
  target.searchParams.set("id", match[2]);
  return NextResponse.rewrite(target);
}
