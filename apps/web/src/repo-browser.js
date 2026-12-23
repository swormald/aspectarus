import { webUrl } from '@aspectarus/core';

export function showRepo(title) {
  document.body.prepend(document.querySelector('#open-repo'));
  document.querySelector('.layout').hidden = true;
  document.querySelector('#repo-view').hidden = false;
  document.querySelector('#repo-title').textContent = title;
  return document.querySelector('#repo-content');
}

export function showTable({ sites, lookupInstitution }, title, globeUrl) {
  const content = showRepo(title);
  const link = document.createElement('a');
  link.href = globeUrl;
  link.textContent = 'Open on globe';
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Filter sites';
  search.setAttribute('aria-label', 'Filter sites');
  const count = document.createElement('p');
  count.setAttribute('role', 'status');
  const detail = document.createElement('p');
  detail.setAttribute('role', 'status');
  const table = document.createElement('table');
  const headers = table.createTHead().insertRow();
  for (const heading of ['Site', 'Location', 'Type', 'Focus']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = heading;
    headers.append(cell);
  }
  const body = table.createTBody();
  let selection = 0;
  const rows = sites.map(site => {
    const row = body.insertRow();
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = site.name;
    button.addEventListener('click', async () => {
      const active = ++selection;
      detail.textContent = site.name;
      try {
        const institution = await lookupInstitution(site.id);
        if (selection === active) detail.textContent = `${site.name} · ${institution.name} · ${site.id}`;
      } catch {
        if (selection === active) detail.textContent = `${site.name} · ${site.id} · Institution unavailable`;
      }
    });
    row.insertCell().append(button);
    for (const key of ['location', 'type', 'focus']) row.insertCell().textContent = site[key];
    return { row, searchText: [site.name, site.location, site.type, site.focus, site.id].join(' ').toLowerCase() };
  });
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    for (const { row, searchText } of rows) {
      row.hidden = !searchText.includes(query);
      shown += Number(!row.hidden);
    }
    count.textContent = `${shown} of ${sites.length} sites`;
  };
  search.addEventListener('input', filter);
  filter();
  const scroller = document.createElement('div');
  scroller.className = 'repo-table';
  scroller.append(table);
  content.append(link, search, count, detail, scroller);
}
