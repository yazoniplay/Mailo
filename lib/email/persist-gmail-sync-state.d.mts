export interface PersistGmailSyncStateInput {
  updateAccount: (payload: Record<string, unknown>) => Promise<{ error?: unknown } | null>;
  upsertSyncState: (payload: Record<string, unknown>) => Promise<{ error?: unknown } | null>;
  accountId: string;
  userId: string;
  syncedAt: string;
  cursor?: string | null;
  failedCount?: number;
}
export declare function persistGmailSyncState(input: PersistGmailSyncStateInput): Promise<{ syncStatus: "retrying" | "healthy" }>;
