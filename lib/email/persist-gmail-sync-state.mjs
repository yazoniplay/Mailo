export async function persistGmailSyncState({
  updateAccount,
  upsertSyncState,
  accountId,
  userId,
  syncedAt,
  cursor,
  retryingCount,
  deadLetterCount = 0,
  failedCount = 0,
}) {
  const unresolvedFailures = retryingCount ?? failedCount;
  const partial = unresolvedFailures > 0;
  const accountPayload = {
    connection_status: "connected",
    ...(partial ? {} : { last_synced_at: syncedAt }),
  };
  const accountResult = await updateAccount(accountPayload);
  if (accountResult?.error) {
    throw new Error("Messages synced, but the account sync timestamp could not be saved.");
  }

  const statePayload = {
    account_id: accountId,
    user_id: userId,
    sync_status: partial ? "retrying" : "healthy",
    last_attempt_at: syncedAt,
    last_error_code: partial
      ? "MESSAGE_FETCH_PARTIAL"
      : deadLetterCount > 0
        ? "MESSAGE_DEAD_LETTERED"
        : null,
    ...(partial ? {} : { sync_cursor: cursor ?? null, last_success_at: syncedAt }),
  };
  const stateResult = await upsertSyncState(statePayload);
  if (stateResult?.error) {
    throw new Error("Messages synced, but the sync status could not be saved.");
  }

  return { syncStatus: partial ? "retrying" : "healthy" };
}
