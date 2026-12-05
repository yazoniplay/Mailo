export async function fetchIndependently(items, fetchOne, onFailure = () => {}) {
  return Promise.all(items.map(async (item) => {
    try {
      return { ok: true, item, value: await fetchOne(item) };
    } catch (error) {
      await onFailure(item, error);
      return { ok: false, item, error };
    }
  }));
}
