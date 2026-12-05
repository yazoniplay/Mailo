export async function reconcilePendingSend({
  createdAt,
  lastReconciledAt,
  reconciliationAttempts = 0,
  messageIdHeader,
  now = Date.now(),
  findSentMessage,
  markSent,
  recordNotFound,
  thresholdMs = 120_000,
  retryIntervalMs = 120_000,
  maxAttempts = 3,
}) {
  const createdTime = new Date(createdAt).getTime();
  if (!Number.isFinite(createdTime) || now - createdTime < thresholdMs) {
    return { status: "pending", reason: "too_early" };
  }
  const lastChecked = lastReconciledAt ? new Date(lastReconciledAt).getTime() : null;
  if (lastChecked !== null && Number.isFinite(lastChecked) && now - lastChecked < retryIntervalMs) {
    return { status: "pending", reason: "check_interval" };
  }

  const match = messageIdHeader ? await findSentMessage(messageIdHeader) : null;
  if (match?.id) {
    await markSent(match.id, new Date(now).toISOString());
    return { status: "sent", messageId: match.id };
  }

  const attempts = reconciliationAttempts + 1;
  const status = attempts >= maxAttempts ? "unconfirmed" : "pending";
  const recorded = await recordNotFound({
    attempts,
    checkedAt: new Date(now).toISOString(),
    status,
    previousAttempts: reconciliationAttempts,
  });
  if (!recorded) return { status: "pending", reason: "concurrent_update" };
  return { status, attempts };
}
