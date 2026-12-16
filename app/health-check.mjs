import { getPixivArtwork } from "./pixiv-data.mjs";
import { getVxPost } from "./vx-post.mjs";
import { fetchApi } from "./upstream.mjs";
import { getProfile } from "./profile-data.mjs";
import { getYouTubeResult } from "./youtube-data.mjs";
import { getYouTubeChannel } from "./youtube-channel-data.mjs";
// Probe the same profile resolver used by the site, without allowing a cached
// response or a working individual post to hide an upstream profile outage.
export async function checkXProfile(fetcher = fetch) {
  const signal = AbortSignal.timeout(10000);
  const primary = "https://api.fxtwitter.com/2/profile/jack";
  const attempts = [];
  const result = await getProfile("jack", async (url, options) => {
    const endpoint = new URL(url);
    const attempt = { endpoint: endpoint.origin + endpoint.pathname };
    attempts.push(attempt);
    try {
      const response = await fetcher(url, {
        ...options,
        next: undefined,
        cache: "no-store",
        signal: AbortSignal.any([signal, options.signal, AbortSignal.timeout(2500)])
      });
      attempt.httpStatus = response.status;
      return response;
    } catch (error) {
      // Only report a safe error category, never an upstream body or message.
      attempt.error = signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network-error";
      throw error;
    }
  });
  const found = result.state === "ready" && result.user?.screen_name.toLowerCase() === "jack";
  const resolution = !found ? "unavailable" : result.partial ? "partial" :
    attempts.some(attempt => attempt.endpoint !== primary) ? "fallback" : "primary";
  return {
    ok: found && !result.partial,
    diagnostics: { resolution, attempts }
  };
}

export async function runHealthChecks(checks) {
  const tasks = checks || {
    pixiv_artwork: async () => { const result = await getPixivArtwork("109546448"); return Boolean(result.item && result.item.images.length); },
    x: async () => { const signal = AbortSignal.timeout(6500); const result = await fetchApi("https://api.fxtwitter.com/2/status/20", (url, options) => fetch(url, { ...options, next: undefined, cache: "no-store", signal: AbortSignal.any([signal, options.signal]) })); return result.state === "ready" && String(result.data?.status?.id) === "20"; },
    x_vx: async () => {
      const signal = AbortSignal.timeout(6500);
      const result = await getVxPost("jack", "20", (url, options) => fetch(url, { ...options, next: undefined, cache: "no-store", signal: AbortSignal.any([signal, options.signal]) }));
      return Boolean(result.post);
    },
    x_profile: () => checkXProfile(),
    youtube_video: async () => { const result = await getYouTubeResult("watch", "jNQXAC9IVRw"); return Boolean(result.item && !result.stale); },
    youtube_post: async () => { const result = await getYouTubeResult("post", "UgkxvF-Ikos2vcUfuu-7iS9zo0eW2S7c5RYG"); return Boolean(result.item && result.item.images.length && !result.stale); },
    youtube_channel: async () => { const result = await getYouTubeChannel("@jawed"); return Boolean(result.channel && result.entries?.length && !result.stale); },
  };
  const results = await Promise.all(Object.entries(tasks).map(async ([service, check]) => {
    const started = Date.now();
    let ok = false, diagnostics;
    try {
      const result = await check();
      if (typeof result === "object" && result !== null) {
        ok = result.ok === true;
        diagnostics = result.diagnostics;
      } else {
        ok = Boolean(result);
      }
    } catch { /* A failing source does not hide other checks. */ }
    return { service, status: ok ? "operational" : "degraded", latencyMs: Date.now() - started, ...(diagnostics ? { diagnostics } : {}) };
  }));
  return { status: results.every(result => result.status === "operational") ? "operational" : "degraded", checkedAt: new Date().toISOString(), checks: results };
}
let saved, pending;
export function cachedHealth() {
  if (saved && Date.now() - saved.at < 60000) return Promise.resolve(saved.result);
  if (pending) return pending;
  pending = runHealthChecks().then(result => { saved = { at: Date.now(), result }; return result; }).finally(() => { pending = null; });
  return pending;
}
