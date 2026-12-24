import { showRepo } from './repo-browser.js';
import { webUrl } from '@aspectarus/core';
import { requireRecords } from '@aspectarus/db';

export async function showPublications({ entry, url }, title) {
  const snapshot = webUrl(entry.entrypoints.snapshot, url);
  const response = await fetch(snapshot, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Could not load the catalog (HTTP ${response.status}).`);
  const records = (await response.text()).split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  await requireRecords(records, { entry, url });
  const ids = new Set();
  for (const record of records) {
    if (![record?.id, record?.title, record?.record_url].every(value => typeof value === 'string' && value.trim())
        || typeof record.author_citation !== 'string' || ids.has(record.id)) throw new Error('Invalid or duplicate publication record.');
    ids.add(record.id);
    webUrl(record.record_url);
    if (record.pdf_asset) webUrl(record.pdf_asset.path, snapshot);
  }

  const content = showRepo(title);
  const search = document.createElement('input');
  search.type = 'search';
  search.setAttribute('aria-label', 'Search publications');
  search.placeholder = 'Title, author, DOI, or PMID';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const list = document.createElement('ol');
  const more = document.createElement('button');
  more.type = 'button';
  more.textContent = 'Show more';
  content.append(search, status, list, more);

  const index = records.map(record => ({
    record,
    terms: [record.title, record.author_citation, record.journal, record.year, record.id,
      record.identifiers?.doi, record.identifiers?.pmid].join(' ').toLowerCase(),
  }));
  let limit = 50;
  function render() {
    const query = search.value.trim().toLowerCase();
    const matches = index.filter(({ terms }) => terms.includes(query));
    list.replaceChildren();
    for (const { record } of matches.slice(0, limit)) {
      const item = document.createElement('li');
      const source = document.createElement('a');
      source.href = record.record_url;
      source.textContent = record.title;
      const citation = document.createElement('p');
      citation.textContent = [record.author_citation, record.journal, record.year].filter(Boolean).join(' · ');
      item.append(source, citation);
      if (record.pdf_asset) {
        const pdf = document.createElement('a');
        pdf.href = webUrl(record.pdf_asset.path, snapshot);
        pdf.textContent = `PDF · ${record.pdf_asset.license}`;
        item.append(pdf);
      }
      list.append(item);
    }
    status.textContent = `Showing ${Math.min(limit, matches.length)} of ${matches.length} publications`;
    more.hidden = matches.length <= limit;
  }
  search.addEventListener('input', () => { limit = 50; render(); });
  more.addEventListener('click', () => { limit += 50; render(); });
  render();
}
