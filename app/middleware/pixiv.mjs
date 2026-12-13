/**
 * Pixiv route handling for middleware.
 * - Legacy /artworks/:id, /users/:id aliases → /pixiv/artworks/:id, /pixiv/users/:id
 * - Localized /:locale/artworks/:id, /:locale/users/:id aliases
 * - Discordbot rewrite → /api/pixiv-preview
 */

export function handlePixivAlias(request, discord) {
  const pixivAlias = /^\/(?:en\/|fr\/|ja\/)?(artworks|users)\/(\d+)\/?$/.exec(request.nextUrl.pathname);
  if (!pixivAlias) return null;
  const target = request.nextUrl.clone();
  target.pathname = `/pixiv/${pixivAlias[1]}/${pixivAlias[2]}`;
  target.search = "";
  return NextResponse.redirect(target);
}

export function handlePixivDiscord(request, discord) {
  if (!discord) return null;
  const pixiv = /^\/pixiv\/artworks\/(\d+)\/?$/.exec(request.nextUrl.pathname);
  if (!pixiv) return null;
  const target = request.nextUrl.clone();
  target.pathname = "/api/pixiv-preview";
  target.search = "";
  target.searchParams.set("id", pixiv[1]);
  return NextResponse.rewrite(target);
}

import { NextResponse } from "next/server";
