import test from "node:test";
import assert from "node:assert/strict";
import { fetchWithProviderRetry } from "../lib/email/provider-fetch.mjs";

test("retries rate limits and honors Retry-After", async () => {
  let calls = 0; const delays = [];
  const response = await fetchWithProviderRetry("https://provider.test/messages", {}, {
    fetchImpl: async () => ++calls === 1 ? new Response("", { status: 429, headers: { "Retry-After": "2" } }) : new Response("ok"),
    sleep: async ms => delays.push(ms), random: () => 0
  });
  assert.equal(response.status, 200); assert.equal(calls, 2); assert.deepEqual(delays, [2000]);
});

test("uses capped exponential backoff for transient server errors", async () => {
  let calls = 0; const delays = [];
  const response = await fetchWithProviderRetry("https://provider.test/messages", {}, {
    maxAttempts: 4, baseDelayMs: 100, maxDelayMs: 250,
    fetchImpl: async () => ++calls < 4 ? new Response("", { status: 503 }) : new Response("ok"),
    sleep: async ms => delays.push(ms), random: () => 0
  });
  assert.equal(response.status, 200); assert.deepEqual(delays, [100, 200, 250]);
});

test("does not retry expired-token responses", async () => {
  let calls = 0;
  const response = await fetchWithProviderRetry("https://provider.test/messages", {}, {
    fetchImpl: async () => { calls++; return new Response("", { status: 401 }); },
    sleep: async () => assert.fail("401 must not retry")
  });
  assert.equal(response.status, 401); assert.equal(calls, 1);
});

test("never retries non-idempotent send requests", async () => {
  let calls = 0;
  const response = await fetchWithProviderRetry("https://provider.test/send", { method: "POST" }, {
    fetchImpl: async () => { calls++; return new Response("", { status: 503 }); },
    sleep: async () => assert.fail("POST must not retry")
  });
  assert.equal(response.status, 503); assert.equal(calls, 1);
});

test("retries transient network failures", async () => {
  let calls = 0;
  const response = await fetchWithProviderRetry("https://provider.test/messages", {}, {
    fetchImpl: async () => { if (++calls === 1) throw new Error("socket reset"); return new Response("ok"); },
    sleep: async () => {}, random: () => 0
  });
  assert.equal(response.status, 200); assert.equal(calls, 2);
});
