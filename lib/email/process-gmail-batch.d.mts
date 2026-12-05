export interface GmailBatchItem { id: string }
export interface GmailBatchResult<T> {
  messages: T[];
  failedMessageIds: string[];
  retryingCount: number;
  deadLetterCount: number;
}
export declare function processGmailBatch<TItem extends GmailBatchItem, TValue>(input: {
  items: TItem[];
  fetchOne: (item: TItem) => Promise<TValue>;
  loadDeadLetterIds: (items: TItem[]) => Promise<string[] | Set<string>>;
  recordFailure: (item: TItem, error: unknown) => Promise<{ status: "retrying" | "dead_letter" }>;
  clearFailure: (item: TItem) => Promise<void>;
}): Promise<GmailBatchResult<TValue>>;
