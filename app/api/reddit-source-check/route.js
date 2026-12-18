export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 15;
export async function GET() {
  const urls = ["https://vxreddit.com/r/FitGirlRepack/comments/1yls39n/i_did_this_thing/", "https://vxreddit.com/comments/1yls39n/", "https://rxddit.com/r/FitGirlRepack/comments/1yls39n/i_did_this_thing/"];
  const results = await Promise.all(urls.map(async url => {
    try {
      const r = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(9000), headers: { "User-Agent": "FxtPreview/1.0 (+https://fxt-pi.vercel.app)" } });
      const html = (await r.text()).slice(0, 256000);
      const location = r.headers.get("location");
      return { status: r.status, video: html.includes("og:video"), redirectHost: location ? new URL(location, url).hostname : null };
    } catch (e) { return { error: e.name }; }
  }));
  return Response.json(results, { headers: { "Cache-Control": "no-store" } });
}
