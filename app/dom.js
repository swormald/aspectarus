// Small helpers that build page elements. Text always goes in as text, never as HTML.
const pageSize = 200;

export function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const link = (text, href) => element('a', { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' });

function valueNode(value) {
  if (typeof value === 'string' && /^https?:\/\//.test(value) && URL.canParse(value)) return link(value, value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function recordDetails(record) {
  return [
    element('h2', { textContent: record.name ?? record.title ?? record.label ?? record.id }),
    element('dl', {}, ...Object.entries(record).filter(([, value]) => JSON.stringify(value).length < 1000)
      .flatMap(([key, value]) => [element('dt', { textContent: key }), element('dd', {}, valueNode(value))])),
  ];
}

// Shows any records as a table. Works like a viewer, so the app can use either.
export function recordTable(container, { records, selected, onSelect }) {
  const columns = [...new Set(records.flatMap(Object.keys))]
    .filter(key => records.every(record => typeof record[key] !== 'object')).slice(0, 8);
  const search = element('input', { type: 'search', placeholder: 'Filter records' });
  search.setAttribute('aria-label', 'Filter records');
  const count = element('p');
  count.setAttribute('role', 'status');
  const body = element('tbody');
  const table = element('table', {},
    element('thead', {}, element('tr', {}, ...columns.map(name => element('th', { scope: 'col', textContent: name })))), body);

  function render() {
    const query = search.value.trim().toLowerCase();
    const matches = records.filter(record => JSON.stringify(record).toLowerCase().includes(query));
    count.textContent = `${matches.length} of ${records.length} records${matches.length > pageSize ? `, first ${pageSize} shown` : ''}`;
    body.replaceChildren(...matches.slice(0, pageSize).map(record => {
      const row = element('tr', {}, ...columns.map((key, index) => {
        const text = String(record[key] ?? '');
        return element('td', {}, index ? text : element('button', { type: 'button', textContent: text || record.id }));
      }));
      row.setAttribute('aria-selected', String(record.id === selected));
      row.addEventListener('click', () => onSelect(record.id));
      return row;
    }));
  }
  search.addEventListener('input', render);
  render();
  container.append(element('div', { className: 'table' }, search, count, table));
  return {
    update(changes) {
      ({ selected = selected } = changes);
      render();
    },
  };
}
