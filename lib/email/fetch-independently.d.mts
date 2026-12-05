export type IndependentFetchResult<TItem, TValue> =
  | { ok: true; item: TItem; value: TValue }
  | { ok: false; item: TItem; error: unknown };

export declare function fetchIndependently<TItem, TValue>(
  items: readonly TItem[],
  fetchOne: (item: TItem) => Promise<TValue>,
  onFailure?: (item: TItem, error: unknown) => void | Promise<void>
): Promise<IndependentFetchResult<TItem, TValue>[]>;
