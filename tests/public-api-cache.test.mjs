import test from "node:test";
import assert from "node:assert/strict";
import { createPublicApiCache } from "../app/upstream.mjs";
test("public API cache coalesces requests, expires and never caches failures", async () => {
  let time = 0, calls = 0;
  const cache = createPublicApiCache(() => time, 60, 2);
  const load = async () => ({ state: "ready", data: { count: ++calls } });
  const result = await Promise.all([cache("a", load), cache("a", load)]);
  assert.equal(calls, 1); assert.deepEqual(result[0], result[1]);
  time = 61; assert.equal((await cache("a", load)).data.count, 2);
  let failures = 0;
  const fail = async () => ({ state: "not-found", data: ++failures });
  await cache("b", fail); await cache("b", fail);
  assert.equal(failures, 2);
});
