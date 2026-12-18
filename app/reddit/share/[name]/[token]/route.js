import { resolveRedditShare } from "../../../../reddit-data.mjs";
import { validRedditName, validRedditShare } from "../../../../reddit-url.mjs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export async function GET(request, { params }) {
  const { name, token } = await params;
  if (!validRedditName(name) || !validRedditShare(token)) return new Response("Reddit link not found.", { status: 404 });
  const path = await resolveRedditShare(name, token);
  const target = path || "/unavailable?return=" + encodeURIComponent("/reddit/share/" + name + "/" + token);
  return new Response(null, { status: 307, headers: { Location: new URL(target, request.url).href, "Cache-Control": "no-store" } });
}
