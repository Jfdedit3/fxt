import test from "node:test";
import assert from "node:assert/strict";
import { requestKey } from "../app/resource-limits.mjs";

const make = (ip) => new Request("https://fxt.test/", { headers: { "x-forwarded-for": ip } });

test("proxy headers are ignored unless the proxy is trusted", () => {
  delete process.env.VERCEL;
  delete process.env.FXT_TRUST_PROXY;
  assert.equal(requestKey(make("1.1.1.1")), requestKey(make("2.2.2.2")));
});

test("proxy headers identify clients when trusted", () => {
  process.env.FXT_TRUST_PROXY = "1";
  try {
    assert.notEqual(requestKey(make("1.1.1.1")), requestKey(make("2.2.2.2")));
  } finally { delete process.env.FXT_TRUST_PROXY; }
});
