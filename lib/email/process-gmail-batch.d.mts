export interface GmailBatchItem { id: string; [key: string]: unknown }
export interface GmailBatchResult<T> {
  messages: T[];
  failedMessageIds: string[];
  retryingCount: number;
  deadLetterCount: number;
}
export declare function processGmailBatch<T>(input: {
  items: GmailBatchItem[];
  fetchOne: (item: GmailBatchItem) => Promise<T>;
  loadDeadLetterIds: (items: GmailBatchItem[]) => Promise<string[] | Set<string>>;
  recordFailure: (item: GmailBatchItem, error: unknown) => Promise<{ status: "retrying" | "dead_letter" }>;
  clearFailure: (item: GmailBatchItem) => Promise<void>;
}): Promise<GmailBatchResult<T>>;
