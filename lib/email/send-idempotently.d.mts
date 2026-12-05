export interface SendIdempotentlyInput {
  requestHash: string;
  reserve: () => Promise<{
    created: boolean;
    status?: "pending" | "sent" | "failed" | "unconfirmed";
    requestHash?: string;
    messageId?: string | null;
  }>;
  claimFailed: () => Promise<boolean>;
  send: () => Promise<{
    ok: boolean;
    messageId?: string | null;
    definitiveFailure?: boolean;
    errorStatus?: number | null;
  }>;
  markSent: (messageId: string | null) => Promise<void>;
  markFailed: (errorStatus: number | null) => Promise<void>;
}
export type SendIdempotentlyResult =
  | { status: "sent"; messageId: string | null; replayed: boolean }
  | { status: "pending" | "conflict" | "unconfirmed" }
  | { status: "failed"; errorStatus: number | null };
export declare function sendIdempotently(input: SendIdempotentlyInput): Promise<SendIdempotentlyResult>;
