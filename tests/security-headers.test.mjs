import test from "node:test";
import assert from "node:assert/strict";
import config from "../next.config.mjs";

test("global response headers prevent MIME sniffing and protect non-player pages", async () => {
  const rules = await config.headers();
  const global = rules.find((rule) => rule.source === "/:path*");
  assert.ok(global, "a global header rule must exist");
  const headers = Object.fromEntries(global.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  assert.equal(headers["x-content-type-options"], "nosniff");
  const framing = rules.find(rule => rule.headers.some(header => header.key === "X-Frame-Options"));
  assert.ok(framing);
  assert.notEqual(framing.source, "/:path*");
  assert.match(framing.source, /player/);
  assert.equal(framing.headers.find(header => header.key === "X-Frame-Options").value, "DENY");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.match(headers["permissions-policy"], /camera=\(\)/);
  assert.match(headers["strict-transport-security"], /max-age=\d+/);
  const framingCsp = framing.headers.find(header => header.key === "Content-Security-Policy").value;
  assert.match(framingCsp, /default-src 'self'/);
  assert.match(framingCsp, /frame-ancestors 'none'/);
  assert.doesNotMatch(framingCsp, /unpkg\.com|cdn\.jsdelivr\.net/);
  const player = rules.find(rule => rule.source === "/:username/status/:id/player");
  assert.ok(player, "the player route must have its own CSP");
  const playerCsp = player.headers.find(header => header.key === "Content-Security-Policy").value;
  assert.match(playerCsp, /frame-ancestors \*/);
  assert.ok(!player.headers.some(header => header.key === "X-Frame-Options"));
});
