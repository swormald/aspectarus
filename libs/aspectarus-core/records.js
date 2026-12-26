// What a record is called, and what the sidebar and the table show of it.

export const nameOf = record => record.name ?? record.title ?? record.label ?? record.id;

// The value of a field. source.license is the field license in source.
export const fieldOf = (record, path) => path.split('.').reduce((value, key) => value?.[key], record);

const texts = new WeakMap();

function textOf(value) {
  if (typeof value === 'object' && value) return Object.entries(value).filter(([key]) => key !== 'parts').map(([, inner]) => textOf(inner)).join(' ');
  return /^https?:/.test(value) ? '' : String(value ?? '');
}

// Whether a record has the text that somebody searches for. Parts and web addresses don't count.
export function matches(record, query) {
  if (!texts.has(record)) texts.set(record, textOf(record).toLowerCase());
  return texts.get(record).includes(query.trim().toLowerCase());
}
