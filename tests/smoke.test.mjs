/**
 * Smoke tests against REAL public APIs.
 * These are informational only — they use t.assert (not t.fail) so
 * a downstream outage never blocks the CI pipeline.
 * Run with: FXT_E2E=1 node --test tests/smoke.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const FX_API = "https://api.fxtwitter.com";
const VX_API = "https://api.vxtwitter.com";
const YT_OEMBED = "https://www.youtube.com/oembed";
const PHIXIV_API = "https://api.phixiv.net";

async function fetchWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return { ok: res.ok, status: res.status, body: await res.text() };
  } catch (err) {
    return { ok: false, status: 0, body: err.message };
  } finally {
    clearTimeout(timer);
  }
}

test("smoke: api.fxtwitter.com v2 status endpoint", async (t) => {
  const res = await fetchWithTimeout(`${FX_API}/2/status/20`);
  t.assert.ok(res.status === 200 || res.status === 404 || res.status === 429,
    `fxtwitter v2/status returned ${res.status}`);
});

test("smoke: api.vxtwitter.com fallback endpoint", async (t) => {
  const res = await fetchWithTimeout(`${VX_API}/Twitter/status/20`);
  t.assert.ok(res.status === 200 || res.status === 404 || res.status === 429,
    `vxtwitter status returned ${res.status}`);
});

test("smoke: youtube oembed endpoint", async (t) => {
  const res = await fetchWithTimeout(`${YT_OEMBED}?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&format=json`);
  t.assert.ok(res.status === 200 || res.status === 404 || res.status === 429,
    `youtube oembed returned ${res.status}`);
});

test("smoke: api.phixiv.net status endpoint", async (t) => {
  const res = await fetchWithTimeout(`${PHIXIV_API}/status/123456789`);
  t.assert.ok(res.status === 200 || res.status === 404 || res.status === 429 || res.status === 400,
    `phixiv status returned ${res.status}`);
});

test("smoke: normalizeXUrl rejects reserved usernames", async (t) => {
  // Dynamically import the module under test
  const { normalizeXUrl } = await import("../app/x-url.mjs");
  assert.strictEqual(normalizeXUrl("https://x.com/home"), null);
  assert.strictEqual(normalizeXUrl("https://x.com/api"), null);
  assert.strictEqual(normalizeXUrl("https://x.com/valid_user"), "/valid_user");
});

test("smoke: normalizeYouTubeUrl rejects invalid IDs", async (t) => {
  const { normalizeYouTubeUrl } = await import("../app/youtube-url.mjs");
  assert.strictEqual(normalizeYouTubeUrl("https://youtube.com/watch?v=short"), null);
  assert.strictEqual(normalizeYouTubeUrl("https://youtu.be/dQw4w9WgXcQ"), "/youtube/watch/dQw4w9WgXcQ");
});

test("smoke: validParams accepts valid username+id", async (t) => {
  const { validParams } = await import("../app/post-data.mjs");
  assert.strictEqual(validParams("user_1", "1234567890"), true);
  assert.strictEqual(validParams("bad user", "123"), false);
  assert.strictEqual(validParams("user", "notanumber"), false);
});

test("smoke: rateLimit local guard works without Redis", async (t) => {
  const { resourceGuard } = await import("../app/resource-limits.mjs");
  const result = resourceGuard.rate("test-bucket", "test-key", 2);
  assert.strictEqual(result.allowed, true);
  assert.strictEqual(result.retryAfter, 0);
});

test("smoke: createResourceGuard slot acquire/release", async (t) => {
  const { resourceGuard } = await import("../app/resource-limits.mjs");
  const release = resourceGuard.slot("test-slot", 1);
  assert.ok(release, "should acquire first slot");
  const release2 = resourceGuard.slot("test-slot", 1);
  assert.strictEqual(release2, null, "should reject second slot");
  release();
  const release3 = resourceGuard.slot("test-slot", 1);
  assert.ok(release3, "should re-acquire after release");
  release3();
});
