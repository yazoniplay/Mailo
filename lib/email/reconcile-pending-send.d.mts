export interface ReconcilePendingSendInput {
  createdAt: string;
  lastReconciledAt?: string | null;
  reconciliationAttempts?: number;
  messageIdHeader?: string | null;
  now?: number;
  findSentMessage: (messageIdHeader: string) => Promise<{ id: string } | null>;
  markSent: (providerMessageId: string, checkedAt: string) => Promise<void>;
  recordNotFound: (input: {
    attempts: number;
    checkedAt: string;
    status: "pending" | "unconfirmed";
    previousAttempts: number;
  }) => Promise<boolean>;
  thresholdMs?: number;
  retryIntervalMs?: number;
  maxAttempts?: number;
}
export declare function reconcilePendingSend(input: ReconcilePendingSendInput): Promise<
  { status: "pending"; reason: string } |
  { status: "sent"; messageId: string } |
  { status: "unconfirmed"; attempts: number }
>;
