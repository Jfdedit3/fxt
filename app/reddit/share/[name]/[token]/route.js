import { resolveRedditShare } from "../../../../reddit-data.mjs";
import { validRedditName, validRedditShare } from "../../../../reddit-url.mjs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export async function GET(request, { params }) {
  const { name, token } = await params;
  if (!validRedditName(name) || !validRedditShare(token)) return new Response("Reddit link not found.", { status: 404 });
  const path = await resolveRedditShare(name, token);
  if (path) return new Response(null, { status: 307, headers: { Location: new URL(path, request.url).href, "Cache-Control": "no-store" } });
  // Keep the original share link usable when Reddit blocks server requests.
  // Both interpolated fields have strict ASCII allowlists above.
  const original = "https://www.reddit.com/r/" + name + "/s/" + token;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Reddit | Fxt</title><style>body{background:#0b0c14;color:#f4f5ff;font:16px system-ui;margin:0;padding:24px}main{max-width:720px;margin:auto}a{color:#70e1f5}p{line-height:1.6}</style></head><body><main><a href="/">fxt.</a><h1>Reddit</h1><p>Reddit n’a pas fourni la destination du lien court. L’aperçu intégré peut être disponible dans ton navigateur.</p><blockquote class="reddit-embed-bq"><a href="${original}">View on Reddit</a></blockquote><script async src="https://embed.reddit.com/widgets.js"></script><p><a href="${original}" target="_blank" rel="noreferrer">Ouvrir sur Reddit ↗</a></p></main></body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
