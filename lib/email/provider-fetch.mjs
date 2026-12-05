const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function retryAfterMs(value, now = Date.now()) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(30_000, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.min(30_000, Math.max(0, date - now)) : null;
}

export async function fetchWithProviderRetry(input, init = {}, options = {}) {
  const method = String(init.method ?? "GET").toUpperCase();
  const retryableMethod = ["GET", "HEAD", "OPTIONS"].includes(method);
  const maxAttempts = retryableMethod ? Math.max(1, options.maxAttempts ?? 4) : 1;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const baseDelayMs = options.baseDelayMs ?? 400;
  const maxDelayMs = options.maxDelayMs ?? 8_000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(input, init);
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      const delay = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
      await sleep(Math.round(delay * (1 + random() * 0.2)));
      continue;
    }
    if (!RETRYABLE_STATUSES.has(response.status) || attempt === maxAttempts) return response;
    const retryAfter = retryAfterMs(response.headers.get("retry-after"));
    const exponential = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
    await sleep(retryAfter ?? Math.round(exponential * (1 + random() * 0.2)));
  }
  throw new Error("Provider request failed after retry attempts.");
}
