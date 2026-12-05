import test from "node:test";
import assert from "node:assert/strict";
import { sendIdempotently } from "../lib/email/send-idempotently.mjs";

function createStore() {
  const records = new Map();
  return {
    records,
    async reserve(key, requestHash) {
      const current = records.get(key);
      if (current) return { created: false, ...current };
      records.set(key, { status: "pending", requestHash, messageId: null });
      return { created: true, status: "pending", requestHash };
    },
    async claimFailed(key) {
      const current = records.get(key);
      if (!current || current.status !== "failed") return false;
      current.status = "pending";
      return true;
    },
    async markSent(key, messageId) {
      const current = records.get(key);
      current.status = "sent";
      current.messageId = messageId;
    },
    async markFailed(key) {
      records.get(key).status = "failed";
    }
  };
}

test("ambiguous timeout leaves the key pending and a client retry cannot send twice", async () => {
  const store = createStore();
  let providerSendCalls = 0;
  const input = {
    requestHash: "same-message",
    reserve: () => store.reserve("key-1", "same-message"),
    claimFailed: () => store.claimFailed("key-1"),
    send: async () => {
      providerSendCalls += 1;
      throw new Error("socket timeout after request dispatch");
    },
    markSent: id => store.markSent("key-1", id),
    markFailed: status => store.markFailed("key-1", status)
  };

  await assert.rejects(() => sendIdempotently(input), /socket timeout/);
  const retry = await sendIdempotently(input);
  assert.deepEqual(retry, { status: "pending" });
  assert.equal(providerSendCalls, 1);
});

test("replaying a successfully sent key returns the original message without sending again", async () => {
  const store = createStore();
  let providerSendCalls = 0;
  const input = {
    requestHash: "same-message",
    reserve: () => store.reserve("key-2", "same-message"),
    claimFailed: () => store.claimFailed("key-2"),
    send: async () => { providerSendCalls += 1; return { ok: true, messageId: "gmail-message-1" }; },
    markSent: id => store.markSent("key-2", id),
    markFailed: status => store.markFailed("key-2", status)
  };
  assert.deepEqual(await sendIdempotently(input), { status: "sent", messageId: "gmail-message-1", replayed: false });
  assert.deepEqual(await sendIdempotently(input), { status: "sent", messageId: "gmail-message-1", replayed: true });
  assert.equal(providerSendCalls, 1);
});

test("rejects reuse of an idempotency key for different message contents", async () => {
  const store = createStore();
  await store.reserve("key-3", "original-hash");
  let providerSendCalls = 0;
  const result = await sendIdempotently({
    requestHash: "different-hash",
    reserve: () => store.reserve("key-3", "different-hash"),
    claimFailed: () => store.claimFailed("key-3"),
    send: async () => { providerSendCalls += 1; return { ok: true }; },
    markSent: async () => {},
    markFailed: async () => {}
  });
  assert.deepEqual(result, { status: "conflict" });
  assert.equal(providerSendCalls, 0);
});

test("allows a definitive provider rejection to be retried with the same unchanged key", async () => {
  const store = createStore();
  let providerSendCalls = 0;
  const input = {
    requestHash: "same-message",
    reserve: () => store.reserve("key-4", "same-message"),
    claimFailed: () => store.claimFailed("key-4"),
    send: async () => {
      providerSendCalls += 1;
      return providerSendCalls === 1
        ? { ok: false, definitiveFailure: true, errorStatus: 400 }
        : { ok: true, messageId: "gmail-message-2" };
    },
    markSent: id => store.markSent("key-4", id),
    markFailed: status => store.markFailed("key-4", status)
  };
  assert.deepEqual(await sendIdempotently(input), { status: "failed", errorStatus: 400 });
  assert.deepEqual(await sendIdempotently(input), { status: "sent", messageId: "gmail-message-2", replayed: false });
  assert.equal(providerSendCalls, 2);
});

test("an unconfirmed send is terminal and cannot be sent again automatically", async () => {
  const store = createStore();
  store.records.set("key-unconfirmed", {
    status: "unconfirmed",
    requestHash: "same-message",
    messageId: null,
  });
  let providerSendCalls = 0;
  const result = await sendIdempotently({
    requestHash: "same-message",
    reserve: () => store.reserve("key-unconfirmed", "same-message"),
    claimFailed: async () => true,
    send: async () => { providerSendCalls += 1; return { ok: true, messageId: "should-not-send" }; },
    markSent: async () => {},
    markFailed: async () => {},
  });
  assert.deepEqual(result, { status: "unconfirmed" });
  assert.equal(providerSendCalls, 0);
});
