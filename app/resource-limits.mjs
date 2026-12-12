import { createHash } from "node:crypto";

export function createResourceGuard(now = Date.now) {
  const windows = new Map();
  const active = new Map();
  return {
    rate(bucket, key, limit, duration = 60000) {
      const time = now();
      const id = `${bucket}:${key}`;
      let record = windows.get(id);
      if (!record || record.until <= time) {
        if (windows.size >= 10000) {
          for (const [name, entry] of windows) if (entry.until <= time) windows.delete(name);
          if (windows.size >= 10000 && !windows.has(id)) return { allowed: false, retryAfter: 60 };
        }
        record = { count: 0, until: time + duration };
        windows.set(id, record);
      }
      if (record.count >= limit) return { allowed: false, retryAfter: Math.max(1, Math.ceil((record.until - time) / 1000)) };
      record.count++;
      return { allowed: true, retryAfter: 0 };
    },
    slot(bucket, limit) {
      const count = active.get(bucket) || 0;
      if (count >= limit) return null;
      active.set(bucket, count + 1);
      let released = false;
      return () => { if (!released) { released = true; active.set(bucket, Math.max(0, (active.get(bucket) || 1) - 1)); } };
    }
  };
}

export const resourceGuard = createResourceGuard();

export function requestKey(request) {
  const address = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anonymous";
  return createHash("sha256").update(address).digest("hex");
}

export function limitedResponse(retryAfter = 30) {
  return Response.json({ error: "Too many media requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });
}


// Optional shared rate limit for serverless deployments; local concurrency remains
// active per process. Never send raw visitor addresses to the Redis service.
const redisScript = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return {n,redis.call('PTTL',KEYS[1])}";
export async function rateRequest(bucket, request, limit, duration = 60000) {
  const key = requestKey(request);
  const local = resourceGuard.rate(bucket, key, limit, duration);
  if (!local.allowed) return local;
  const endpoint = process.env.FXT_REDIS_REST_URL, token = process.env.FXT_REDIS_REST_TOKEN;
  if (!endpoint || !token) return local;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password) return local;
    const response = await fetch(url.href, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(["EVAL", redisScript, "1", "fxt:rate:" + bucket + ":" + key, String(duration)]), signal: AbortSignal.timeout(1500), redirect: "error", cache: "no-store" });
    if (!response.ok) return local;
    const result = (await response.json()).result;
    if (!Array.isArray(result) || !Number.isFinite(result[0]) || !Number.isFinite(result[1])) return local;
    return { allowed: result[0] <= limit, retryAfter: result[0] <= limit ? 0 : Math.max(1, Math.ceil(result[1] / 1000)) };
  } catch { return local; }
}
