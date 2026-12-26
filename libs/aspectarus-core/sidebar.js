// The sidebar: every record that is shown, a search, and the details of the selected one.
import { element, sentence, valueNode } from './dom.js';
import { fieldOf, matches, nameOf } from './records.js';

export const sidebarHtml = `
  <aside class="sidebar" aria-label="Records">
    <slot name="header"></slot>
    <input type="search">
    <div class="list"><ul></ul></div>
    <section class="card">
      <div class="heading">
        <h2 aria-live="polite"></h2>
        <button type="button" aria-expanded="false" aria-label="Show details"></button>
      </div>
      <div class="details"></div>
    </section>
  </aside>`;

// onSelect gets the ids of a record and maybe a part. onSearch is called when the search changes.
export function createSidebar(root, { search = '', onSelect, onSearch }) {
  const find = selector => root.querySelector(`.sidebar ${selector}`);
  const input = find('input');
  const list = find('.list ul');
  const toggle = find('.heading button');
  let entries = new Map(); // record id -> { record, db, row }
  let dbs = []; // the manifests of the dbs
  let place = {};
  let test = () => true;
  let typing;
  input.value = search;

  input.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(onSearch, 150);
  });
  // In a narrow place the sidebar is a drawer that shows only a name until it's opened.
  toggle.addEventListener('click', () => {
    const open = find('').toggleAttribute('data-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Hide details' : 'Show details');
  });

  const button = (onclick, ...children) => element('button', { type: 'button', onclick }, ...children);

  function rowOf(record, { note = [] }) {
    const notes = note.map(path => fieldOf(record, path)).filter(Boolean).map(text => element('span', { textContent: text }));
    return element('li', {}, button(() => onSelect(record.id), nameOf(record), ...notes.length ? [element('small', {}, ...notes)] : []));
  }

  function rowsOf(record, { details }) {
    const fields = details ? Object.entries(details)
      : Object.keys(record).filter(key => key !== 'parts').map(key => [key, sentence(key)]);
    return fields.map(([path, label]) => [label, fieldOf(record, path)])
      .filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== nameOf(record));
  }

  function showDetails() {
    const { record, db } = entries.get(place.record) ?? {};
    const part = record?.parts?.find(({ id }) => id === place.part);
    find('h2').textContent = part ? part.label : record ? nameOf(record) : 'Nothing selected';
    find('.details').replaceChildren(...record
      ? [element('dl', {}, ...[...part ? [['Part of', nameOf(record)]] : [], ...rowsOf(record, db)]
        .map(([label, value]) => element('div', {}, element('dt', { textContent: label }), element('dd', {}, valueNode(value)))))]
      : dbs.map(({ description = '' }) => element('p', { textContent: description })));
  }

  // The parts of the selected record are under it in the list.
  function showParts() {
    list.querySelector('.parts')?.remove();
    const { record, row } = entries.get(place.record) ?? {};
    if (!record?.parts?.length) return;
    row.append(element('ul', { className: 'parts' }, ...record.parts.map(({ id, label }) => {
      const item = button(() => onSelect(record.id, id), label);
      item.setAttribute('aria-pressed', String(id === place.part));
      return element('li', {}, item);
    })));
  }

  function hideRows() {
    const query = input.value.trim().toLowerCase();
    for (const { record, row } of entries.values()) {
      const parts = [...row.querySelectorAll('.parts li')];
      const found = parts.filter(({ textContent }) => textContent.toLowerCase().includes(query));
      for (const part of parts) part.hidden = found.length > 0 && !found.includes(part);
      row.hidden = !test(record) && !(query && found.length);
    }
  }

  // Scrolls only the list, never the page around it.
  function showRow() {
    const row = list.querySelector('.parts [aria-pressed=true]') ?? entries.get(place.record)?.row.firstChild;
    if (!row) return;
    const box = list.parentElement.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < box.top + 12) list.scrollTop -= box.top + 12 - top;
    else if (bottom > box.bottom - 12) list.scrollTop += Math.min(bottom - box.bottom + 12, top - box.top - 12);
  }

  return {
    get search() { return input.value; },
    matches: record => matches(record, input.value),

    // Lists the records of some dbs: [{ manifest, records }].
    fill(shown, text) {
      clearTimeout(typing);
      input.value = text;
      dbs = shown.map(({ manifest }) => manifest);
      input.placeholder = `Search ${dbs.map(({ name }) => name).join(', ')}`;
      input.setAttribute('aria-label', input.placeholder);
      entries = new Map(shown.flatMap(({ manifest: { db }, records }) => records.map(record => [record.id, { record, db, row: rowOf(record, db) }])));
      list.replaceChildren(...[...entries.values()].map(({ row }) => row));
      list.scrollTop = 0;
    },

    // Shows only the records that pass a test.
    filter(next) {
      test = next;
      hideRows();
    },

    select(next) {
      const other = next.record !== place.record;
      place = next;
      for (const [id, { row }] of entries) row.firstChild.setAttribute('aria-pressed', String(id === place.record));
      showParts();
      hideRows();
      showDetails();
      if (other) find('.card').scrollTop = 0;
      showRow();
    },
  };
}
