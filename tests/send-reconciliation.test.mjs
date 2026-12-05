import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePendingSend } from "../lib/email/reconcile-pending-send.mjs";

const base = {
  createdAt: "2026-12-05T19:00:00.000Z",
  messageIdHeader: "<mailo.test-key@mailo.app>",
};

test("confirms an ambiguous send when Gmail Sent contains the exact Message-ID", async () => {
  let marked = null;
  let queried = null;
  const result = await reconcilePendingSend({
    ...base,
    now: Date.parse("2026-12-05T19:03:00.000Z"),
    findSentMessage: async (messageId) => { queried = messageId; return { id: "gmail-message-123" }; },
    markSent: async (id, checkedAt) => { marked = { id, checkedAt }; },
    recordNotFound: async () => assert.fail("found message must not record a miss"),
  });
  assert.equal(queried, base.messageIdHeader);
  assert.deepEqual(marked, { id: "gmail-message-123", checkedAt: "2026-12-05T19:03:00.000Z" });
  assert.deepEqual(result, { status: "sent", messageId: "gmail-message-123" });
});

test("rechecks absence and moves a pending send to unconfirmed after three spaced checks", async () => {
  let attempts = 0;
  let finalStatus = null;
  const recordNotFound = async (input) => {
    attempts = input.attempts;
    finalStatus = input.status;
    return true;
  };
  const findSentMessage = async () => null;
  const first = await reconcilePendingSend({
    ...base, now: Date.parse("2026-12-05T19:03:00.000Z"),
    findSentMessage, markSent: async () => assert.fail(), recordNotFound,
  });
  const second = await reconcilePendingSend({
    ...base, reconciliationAttempts: 1, lastReconciledAt: "2026-12-05T19:03:00.000Z",
    now: Date.parse("2026-12-05T19:05:00.000Z"),
    findSentMessage, markSent: async () => assert.fail(), recordNotFound,
  });
  const third = await reconcilePendingSend({
    ...base, reconciliationAttempts: 2, lastReconciledAt: "2026-12-05T19:05:00.000Z",
    now: Date.parse("2026-12-05T19:07:00.000Z"),
    findSentMessage, markSent: async () => assert.fail(), recordNotFound,
  });
  assert.deepEqual(first, { status: "pending", attempts: 1 });
  assert.deepEqual(second, { status: "pending", attempts: 2 });
  assert.deepEqual(third, { status: "unconfirmed", attempts: 3 });
  assert.equal(attempts, 3);
  assert.equal(finalStatus, "unconfirmed");
});

test("does not query Gmail before the two-minute threshold", async () => {
  let queried = false;
  const result = await reconcilePendingSend({
    ...base,
    now: Date.parse("2026-12-05T19:01:59.000Z"),
    findSentMessage: async () => { queried = true; return null; },
    markSent: async () => {},
    recordNotFound: async () => true,
  });
  assert.deepEqual(result, { status: "pending", reason: "too_early" });
  assert.equal(queried, false);
});

test("provider lookup errors leave the send pending for a later reconciliation", async () => {
  let recorded = false;
  await assert.rejects(() => reconcilePendingSend({
    ...base,
    now: Date.parse("2026-12-05T19:03:00.000Z"),
    findSentMessage: async () => { throw new Error("Gmail API temporarily unavailable"); },
    markSent: async () => {},
    recordNotFound: async () => { recorded = true; return true; },
  }), /temporarily unavailable/);
  assert.equal(recorded, false);
});
