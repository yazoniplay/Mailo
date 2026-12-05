import test from "node:test";
import assert from "node:assert/strict";
import { processGmailBatch } from "../lib/email/process-gmail-batch.mjs";
import { persistGmailSyncState } from "../lib/email/persist-gmail-sync-state.mjs";

test("permanently failing Gmail message is dead-lettered and no longer stalls later syncs", async () => {
  const deadLetters = new Map();
  let badFetches = 0;
  const items = [{ id: "good-1" }, { id: "deleted-forever" }, { id: "good-2" }];

  const runSyncBatch = () => processGmailBatch({
    items,
    loadDeadLetterIds: async () => [...deadLetters.entries()]
      .filter(([, value]) => value.status === "dead_letter")
      .map(([id]) => id),
    fetchOne: async (item) => {
      if (item.id === "deleted-forever") {
        badFetches += 1;
        throw new Error("Gmail HTTP 404: message no longer exists");
      }
      return { id: item.id, saved: true };
    },
    recordFailure: async (item, error) => {
      const current = deadLetters.get(item.id) ?? { attempts: 0, status: "retrying" };
      current.attempts += 1;
      current.lastError = error.message;
      if (current.attempts >= 3) current.status = "dead_letter";
      deadLetters.set(item.id, current);
      return { status: current.status };
    },
    clearFailure: async (item) => { deadLetters.delete(item.id); },
  });

  const first = await runSyncBatch();
  assert.equal(first.retryingCount, 1);
  assert.equal(first.deadLetterCount, 0);
  assert.equal(first.messages.length, 2);

  const second = await runSyncBatch();
  assert.equal(second.retryingCount, 1);
  assert.equal(second.deadLetterCount, 0);

  const third = await runSyncBatch();
  assert.equal(third.retryingCount, 0);
  assert.equal(third.deadLetterCount, 1);
  assert.deepEqual(deadLetters.get("deleted-forever"), {
    attempts: 3,
    status: "dead_letter",
    lastError: "Gmail HTTP 404: message no longer exists",
  });

  const beforeFourthRun = badFetches;
  const fourth = await runSyncBatch();
  assert.equal(badFetches, beforeFourthRun, "dead-lettered message must not be fetched again");
  assert.equal(fourth.retryingCount, 0);
  assert.equal(fourth.deadLetterCount, 1);
  assert.deepEqual(fourth.messages.map((message) => message.id), ["good-1", "good-2"]);

  const writes = {};
  const state = await persistGmailSyncState({
    accountId: "account-1",
    userId: "user-1",
    syncedAt: "2026-12-05T20:00:00.000Z",
    cursor: "next-page",
    retryingCount: fourth.retryingCount,
    deadLetterCount: fourth.deadLetterCount,
    updateAccount: async (payload) => { writes.account = payload; return { error: null }; },
    upsertSyncState: async (payload) => { writes.state = payload; return { error: null }; },
  });
  assert.equal(state.syncStatus, "healthy");
  assert.equal(writes.state.sync_cursor, "next-page");
  assert.equal(writes.state.last_success_at, "2026-12-05T20:00:00.000Z");
  assert.equal(writes.state.last_error_code, "MESSAGE_DEAD_LETTERED");
  assert.equal(badFetches, 3);
});
