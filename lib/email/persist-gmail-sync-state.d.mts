export interface PersistGmailSyncStateInput {
  updateAccount: (payload: Record<string, unknown>) => Promise<{ error?: unknown } | null>;
  upsertSyncState: (payload: Record<string, unknown>) => Promise<{ error?: unknown } | null>;
  accountId: string;
  userId: string;
  syncedAt: string;
  cursor?: string | null;
  retryingCount?: number;
  deadLetterCount?: number;
  /** @deprecated Use retryingCount. Kept for older callers/tests. */
  failedCount?: number;
}
export declare function persistGmailSyncState(input: PersistGmailSyncStateInput): Promise<{ syncStatus: "retrying" | "healthy" }>;
