// Shows records of any format as a table. The stage uses it where a place has no viewer.
import { element } from './dom.js';

const pageSize = 200;

export function createTable(container, { data, selected, onSelect }) {
  const count = element('p');
  count.setAttribute('role', 'status');
  const table = element('table');
  const root = element('div', { className: 'table', tabIndex: 0 }, count, table);
  container.append(root);

  function render() {
    // A db with several formats has the same records in each.
    const records = [...new Map(data.flatMap(set => set.records).map(record => [record.id, record])).values()];
    const columns = [...new Set(records.flatMap(Object.keys))]
      .filter(key => records.every(record => typeof record[key] !== 'object')).slice(0, 8);
    count.textContent = `${records.length.toLocaleString('en')} records${records.length > pageSize ? `, first ${pageSize} shown` : ''}`;
    table.replaceChildren(
      element('thead', {}, element('tr', {}, ...columns.map(name => element('th', { scope: 'col', textContent: name })))),
      element('tbody', {}, ...records.slice(0, pageSize).map(record => {
        const row = element('tr', { onclick: () => onSelect(record.id) }, ...columns.map((key, index) => {
          const text = String(record[key] ?? '');
          return element('td', {}, index ? text : element('button', { type: 'button', textContent: text || record.id }));
        }));
        row.setAttribute('aria-selected', String(record.id === selected));
        return row;
      })),
    );
  }
  render();

  return {
    update(changes) {
      ({ data = data, selected = selected } = changes);
      render();
    },
    setInsets({ left, right }) {
      root.style.paddingInline = `calc(1rem + ${left}px) calc(1rem + ${right}px)`;
    },
    destroy() {},
  };
}
