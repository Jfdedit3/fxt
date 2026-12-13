async function requestApi(url, fetcher) {
  let last = { state: "unavailable", data: null };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetcher(url, {
        headers: { Accept: "application/json", "User-Agent": "FxtPreview/1.0 (+https://fxt-pi.vercel.app)" },
        signal: AbortSignal.timeout(4500),
        cache: "no-store"
      });
      if (response.status === 204) return { state: "ready", data: { results: [] } };
      if (response.status === 400) { await response.body?.cancel(); return { state: "invalid", data: null }; }
      if (response.status === 404) { await response.body?.cancel(); return { state: "not-found", data: null }; }
      if (!response.ok) {
        await response.body?.cancel();
        last = { state: "unavailable", data: null };
        if (![429, 500, 502, 503, 504].includes(response.status)) return last;
        continue;
      }
      const data = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return last;
      if (data.code === 404) return { state: "not-found", data: null };
      if (data.code !== undefined && data.code !== 200) return last;
      return { state: "ready", data };
    } catch { last = { state: "unavailable", data: null }; }
  }
  return last;
}

// Local in-memory cache (fallback when Redis not configured)
export function createPublicApiCache(now = Date.now, ttl = 60000, max = 256) {
  const values = new Map(), pending = new Map();
  return async function cached(key, load) {
    const saved = values.get(key);
    if (saved && saved.until > now()) return saved.result;
    if (saved) values.delete(key);
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= max) return load();
    const promise = Promise.resolve().then(load).then(result => {
      if (result.state === "ready") {
        if (values.size >= max) values.delete(values.keys().next().value);
        values.set(key, { result, until: now() + ttl });
      }
      return result;
    }).finally(() => pending.delete(key));
    pending.set(key, promise);
    return promise;
  };
}
const localCache = createPublicApiCache();

// Redis-backed cache (when configured)
import { cacheGet, cacheSet, isConfigured as redisConfigured } from "./redis.mjs";
const CACHE_TTL_MS = 60000;

async function redisCacheGet(key) {
  if (!redisConfigured()) return null;
  return cacheGet("upstream:" + key);
}

async function redisCacheSet(key, value) {
  if (!redisConfigured()) return;
  await cacheSet("upstream:" + key, value, CACHE_TTL_MS);
}

export async function fetchApi(url, fetcher = fetch) {
  if (fetcher !== fetch || process.env.FXT_E2E === "1") return requestApi(url, fetcher);

  // Try Redis cache first
  const redisCached = await redisCacheGet(url);
  if (redisCached) return redisCached;

  // Fallback to local cache (which deduplicates concurrent requests)
  const result = await localCache(url, () => requestApi(url, fetcher));

  // Populate Redis cache on success
  if (result.state === "ready") {
    await redisCacheSet(url, result);
  }
  return result;
}
