import test from "node:test";
import assert from "node:assert/strict";
import { fetchWithProviderRetry } from "../lib/email/provider-fetch.mjs";
import { fetchIndependently } from "../lib/email/fetch-independently.mjs";
import { persistGmailSyncState } from "../lib/email/persist-gmail-sync-state.mjs";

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

test("one failed message is isolated while the other 49 messages sync", async () => {
  const ids = Array.from({ length: 50 }, (_, index) => "message-" + index);
  const attempts = new Map();
  const failures = [];
  const results = await fetchIndependently(ids, async (id) => {
    const response = await fetchWithProviderRetry("https://gmail.test/" + id, {}, {
      maxAttempts: 4,
      baseDelayMs: 1,
      fetchImpl: async () => {
        attempts.set(id, (attempts.get(id) ?? 0) + 1);
        return id === "message-24"
          ? new Response("", { status: 503 })
          : new Response(JSON.stringify({ id }), { status: 200 });
      },
      sleep: async () => {},
      random: () => 0
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }, (id, error) => failures.push({ id, message: error.message }));

  const saved = results.filter(result => result.ok);
  const failed = results.filter(result => !result.ok);
  assert.equal(saved.length, 49);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].item, "message-24");
  assert.equal(attempts.get("message-24"), 4);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].id, "message-24");
});

test("successful sync persists both last-success timestamps and healthy state", async () => {
  const writes = {};
  const result = await persistGmailSyncState({
    accountId: "account-1", userId: "user-1", syncedAt: "2026-12-05T12:00:00.000Z", cursor: "page-2",
    updateAccount: async payload => { writes.account = payload; return { error: null }; },
    upsertSyncState: async payload => { writes.state = payload; return { error: null }; }
  });
  assert.deepEqual(writes.account, { connection_status: "connected", last_synced_at: "2026-12-05T12:00:00.000Z" });
  assert.deepEqual(writes.state, {
    account_id: "account-1", user_id: "user-1", sync_status: "healthy",
    last_attempt_at: "2026-12-05T12:00:00.000Z", last_error_code: null,
    sync_cursor: "page-2", last_success_at: "2026-12-05T12:00:00.000Z"
  });
  assert.deepEqual(result, { syncStatus: "healthy" });
});

test("partial sync preserves successful messages but does not advance success timestamps", async () => {
  const writes = {};
  const result = await persistGmailSyncState({
    accountId: "account-1", userId: "user-1", syncedAt: "2026-12-05T12:00:00.000Z", cursor: "page-2", failedCount: 1,
    updateAccount: async payload => { writes.account = payload; return { error: null }; },
    upsertSyncState: async payload => { writes.state = payload; return { error: null }; }
  });
  assert.deepEqual(writes.account, { connection_status: "connected" });
  assert.deepEqual(writes.state, {
    account_id: "account-1", user_id: "user-1", sync_status: "retrying",
    last_attempt_at: "2026-12-05T12:00:00.000Z", last_error_code: "MESSAGE_FETCH_PARTIAL"
  });
  assert.deepEqual(result, { syncStatus: "retrying" });
});

test("sync-state persistence reports account timestamp write failures", async () => {
  await assert.rejects(() => persistGmailSyncState({
    accountId: "account-1", userId: "user-1", syncedAt: "2026-12-05T12:00:00.000Z",
    updateAccount: async () => ({ error: new Error("db write failed") }),
    upsertSyncState: async () => ({ error: null })
  }), /account sync timestamp could not be saved/);
});

test("sync-state persistence reports sync status write failures", async () => {
  await assert.rejects(() => persistGmailSyncState({
    accountId: "account-1", userId: "user-1", syncedAt: "2026-12-05T12:00:00.000Z",
    updateAccount: async () => ({ error: null }),
    upsertSyncState: async () => ({ error: new Error("db write failed") })
  }), /sync status could not be saved/);
});
