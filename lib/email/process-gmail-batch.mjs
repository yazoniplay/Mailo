import { fetchIndependently } from "./fetch-independently.mjs";

export async function processGmailBatch({
  items,
  fetchOne,
  loadDeadLetterIds,
  recordFailure,
  clearFailure,
}) {
  const deadLetterIds = new Set(await loadDeadLetterIds(items));
  const eligible = items.filter((item) => !deadLetterIds.has(item.id));
  let retryingCount = 0;
  let newlyDeadLetteredCount = 0;

  const results = await fetchIndependently(eligible, fetchOne, async (item, error) => {
    const outcome = await recordFailure(item, error);
    if (outcome?.status === "dead_letter") newlyDeadLetteredCount += 1;
    else retryingCount += 1;
  });

  const messages = [];
  for (const result of results) {
    if (!result.ok) continue;
    messages.push(result.value);
    await clearFailure(result.item);
  }

  return {
    messages,
    failedMessageIds: results.filter((result) => !result.ok).map((result) => result.item.id),
    retryingCount,
    deadLetterCount: deadLetterIds.size + newlyDeadLetteredCount,
  };
}
