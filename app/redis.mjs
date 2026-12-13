/**
 * Upstash Redis REST client for distributed rate limiting and shared caching.
 * Only used when FXT_REDIS_REST_URL and FXT_REDIS_REST_TOKEN are set.
 * All keys are prefixed with "fxt:" and visitor IPs are never sent raw.
 */

const REDIS_URL = process.env.FXT_REDIS_REST_URL;
const REDIS_TOKEN = process.env.FXT_REDIS_REST_TOKEN;

function isConfigured() {
  return REDIS_URL && REDIS_TOKEN;
}

function validateUrl() {
  if (!isConfigured()) return null;
  try {
    const url = new URL(REDIS_URL);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

async function redisRequest(command, ...args) {
  const base = validateUrl();
  if (!base) return null;
  try {
    const response = await fetch(base, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + REDIS_TOKEN,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([command, ...args]),
      signal: AbortSignal.timeout(1500),
      redirect: "error",
      cache: "no-store"
    });
    if (!response.ok) return null;
    const json = await response.json();
    return json.result ?? null;
  } catch {
    return null;
  }
}

/**
 * Increment a counter with TTL (milliseconds). Returns { count, ttlMs } or null.
 */
export async function rateLimit(key, limit, ttlMs) {
  if (!isConfigured()) return null;
  const script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return {n,redis.call('PTTL',KEYS[1])}";
  const result = await redisRequest("EVAL", script, "1", "fxt:rate:" + key, String(ttlMs));
  if (!Array.isArray(result) || !Number.isFinite(result[0]) || !Number.isFinite(result[1])) return null;
  return { count: result[0], ttlMs: result[1], allowed: result[0] <= limit };
}

/**
 * Returns a release function, false at capacity, or null if Redis is unavailable.
 */
export async function acquireSlot(bucket, limit, ttlMs = 30000) {
  if (!isConfigured()) return null;
  const key = "fxt:slot:" + bucket;
  const script = "local current = redis.call('GET', KEYS[1]); current = tonumber(current) or 0; if current >= tonumber(ARGV[1]) then return {0, current} end; local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end; return {1, n}";
  const result = await redisRequest("EVAL", script, "1", key, String(limit), String(ttlMs));
  if (!Array.isArray(result)) return null;
  if (result[0] === 0) return false;
  if (result[0] !== 1) return null;
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await redisRequest("EVAL", "local n=redis.call('DECR',KEYS[1]); if n<=0 then redis.call('DEL',KEYS[1]) end; return n", "1", key);
  };
}

/**
 * Get cached value. Returns parsed JSON or null.
 */
export async function cacheGet(key) {
  if (!isConfigured()) return null;
  const result = await redisRequest("GET", "fxt:cache:" + key);
  if (result === null || result === "") return null;
  try { return JSON.parse(result); } catch { return null; }
}

/**
 * Set cached value with TTL (milliseconds). Value must be JSON-serializable.
 */
export async function cacheSet(key, value, ttlMs) {
  if (!isConfigured()) return false;
  const result = await redisRequest("SET", "fxt:cache:" + key, JSON.stringify(value), "PX", String(ttlMs));
  return result === "OK";
}

/**
 * Delete a cache key.
 */
export async function cacheDel(key) {
  if (!isConfigured()) return;
  await redisRequest("DEL", "fxt:cache:" + key);
}

/**
 * Check if Redis is configured and reachable (for health endpoint).
 */
export async function healthCheck() {
  if (!isConfigured()) return { configured: false };
  const result = await redisRequest("PING");
  return { configured: true, reachable: result === "PONG" };
}

export { isConfigured };
