import { handleRedditAlias, handleRedditDiscord } from "./app/middleware/reddit.mjs";
import { handlePixivAlias, handlePixivDiscord } from "./app/middleware/pixiv.mjs";
import { handleYoutubeLegacy, handleYoutubeHandle, handleYoutubeDiscord } from "./app/middleware/youtube.mjs";
import { handleXMediaAlias, handleXStatusDiscord } from "./app/middleware/x.mjs";
import { NextResponse } from "next/server.js";

export function middleware(request) {
  const discord = /Discordbot\//i.test(request.headers.get("user-agent") || "");

  const redditAlias = handleRedditAlias(request);
  if (redditAlias) return redditAlias;

  // 1. Pixiv legacy aliases (redirect for all clients)
  const pixivRedirect = handlePixivAlias(request);
  if (pixivRedirect) return pixivRedirect;

  // 2. YouTube legacy aliases (redirect for all clients)
  const youtubeLegacy = handleYoutubeLegacy(request);
  if (youtubeLegacy) return youtubeLegacy;

  // 3. YouTube @handle alias (redirect for all clients)
  const youtubeHandle = handleYoutubeHandle(request);
  if (youtubeHandle) return youtubeHandle;

  // 4. X media / anonymous aliases
  const xAlias = handleXMediaAlias(request, discord);
  if (xAlias) return xAlias;

  // Non-Discord clients: nothing else to rewrite
  if (!discord) return NextResponse.next();

  const redditRewrite = handleRedditDiscord(request, discord);
  if (redditRewrite) return redditRewrite;

  // 5. Discordbot-specific rewrites
  const pixivRewrite = handlePixivDiscord(request, discord);
  if (pixivRewrite) return pixivRewrite;

  const youtubeRewrite = handleYoutubeDiscord(request, discord);
  if (youtubeRewrite) return youtubeRewrite;

  const xStatusRewrite = handleXStatusDiscord(request, discord);
  if (xStatusRewrite) return xStatusRewrite;

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/r/:path*",
    "/u/:name",
    "/comments/:path*",
    "/gallery/:id",
    "/reddit/comments/:id",
    "/:username/status/:id",
    "/:username/status/:id/:media/:index",
    "/i/web/status/:id",
    "/i/web/status/:id/:media/:index",
    "/youtube/:kind/:id",
    "/:handle",
    "/:handle/:tab",
    "/c/:name/:tab",
    "/user/:name/:tab",
    "/pixiv/artworks/:id",
    "/:locale/artworks/:id",
    "/:locale/users/:id"
  ]
};

