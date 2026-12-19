import { createHash } from "node:crypto";
import { rateLimit, acquireSlot } from "./redis.mjs";

export function createResourceGuard(now = Date.now) {
  const windows = new Map();
  const active = new Map();
  return {
    rate(bucket, key, limit, duration = 60000) {
      const time = now();
      const id = bucket + ":" + key;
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

const trustProxyHeaders = () => Boolean(process.env.VERCEL) || process.env.FXT_TRUST_PROXY === "1";

export function requestKey(request) {
  let address = "anonymous";
  if (trustProxyHeaders()) {
    address = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || address;
  }
  return createHash("sha256").update(address).digest("hex");
}

export function limitedResponse(retryAfter = 30) {
  return Response.json({ error: "Too many media requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });
}

/**
 * Distributed rate limit check (Redis-backed when configured).
 * Falls back to local-only if Redis unavailable.
 * @returns { allowed: boolean, retryAfter: number, distributed: boolean }
 */
export async function rateRequest(bucket, request, limit, duration = 60000) {
  const key = requestKey(request);
  const local = resourceGuard.rate(bucket, key, limit, duration);
  if (!local.allowed) return { ...local, distributed: false };
  const distributed = await rateLimit(bucket + ":" + key, limit, duration);
  if (distributed === null) return { ...local, distributed: false };
  return { allowed: distributed.allowed, retryAfter: distributed.allowed ? 0 : Math.max(1, Math.ceil(distributed.ttlMs / 1000)), distributed: true };
}

/**
 * Distributed concurrency slot (semaphore).
 * Returns a release function or null if a limit is reached.
 * Local fallback still applies per-process.
 */
export async function slotRequest(bucket, limit, ttlMs = 30000) {
  const localRelease = resourceGuard.slot(bucket, limit);
  if (!localRelease) return null;
  const distributedRelease = await acquireSlot(bucket, limit, ttlMs);
  if (distributedRelease === null) return localRelease;
  if (distributedRelease === false) {
    localRelease();
    return null;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    localRelease();
    await distributedRelease();
  };
}
