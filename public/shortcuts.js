// The search in the keyboard overview: a row stays when every typed word is in its keys, its text or its group.
const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function matchesShortcut(query, ...texts) {
  const row = plain(texts.join(' '));
  return plain(query).split(/\s+/).every(word => row.includes(word));
}
