export interface ProviderRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
}
export declare function fetchWithProviderRetry(input: RequestInfo | URL, init?: RequestInit, options?: ProviderRetryOptions): Promise<Response>;
