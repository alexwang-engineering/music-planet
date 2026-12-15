// The list under the search box: recent searches and NetEase's 热搜榜 while
// the box is empty, keyword suggestions while typing. Pure helpers here; the
// renderer in index.html draws the list and handles the keys.

export const MAX_RECENT = 10;

/** Puts a query at the front of the recent list (no duplicates, ignoring case and spacing). */
export function rememberQuery(list, q, max = MAX_RECENT) {
  const query = String(q || '').trim().replace(/\s+/g, ' ');
  if (!query) return [...(list || [])];
  const key = query.toLowerCase();
  return [query, ...(list || []).filter(x => String(x).toLowerCase() !== key)].slice(0, max);
}

/** /search/hot/detail → [{ word, note, hot }], at most `limit`. */
export function shapeHotList(data, limit = 10) {
  return (Array.isArray(data?.data) ? data.data : [])
    .filter(x => x && typeof x.searchWord === 'string' && x.searchWord.trim())
    .slice(0, limit)
    .map(x => ({ word: x.searchWord.trim(), note: typeof x.content === 'string' ? x.content.trim() : '', hot: x.iconType === 1 }));
}

/** /search/suggest?type=mobile → keyword strings, without the query itself. */
export function shapeSuggest(data, q, limit = 8) {
  const words = (data?.result?.allMatch || []).map(x => x?.keyword).filter(k => typeof k === 'string' && k.trim());
  const self = String(q || '').trim().toLowerCase();
  return [...new Set(words.map(k => k.trim()))].filter(k => k.toLowerCase() !== self).slice(0, limit);
}
