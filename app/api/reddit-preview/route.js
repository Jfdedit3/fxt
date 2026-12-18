import { getRedditPost } from "../../reddit-data.mjs";
import { redditPreviewHtml } from "../../reddit-preview.mjs";
import { rateRequest, limitedResponse } from "../../resource-limits.mjs";
import { siteOrigin } from "../../site-url.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export async function GET(request) {
  const rate = await rateRequest("reddit-preview", request, 60);
  if (!rate.allowed) return limitedResponse(rate.retryAfter);
  const url = new URL(request.url), result = await getRedditPost(url.searchParams.get("id"));
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", Vary: "User-Agent", "X-Content-Type-Options": "nosniff" };
  if (!result.item) return new Response("Reddit content unavailable.", { status: result.state === "not-found" ? 404 : result.state === "restricted" ? 403 : 503, headers: { ...headers, "X-Robots-Tag": "noindex", ...(result.state === "unavailable" ? { "Retry-After": "30" } : {}) } });
  return new Response(redditPreviewHtml(result.item, siteOrigin()), { headers });
}
