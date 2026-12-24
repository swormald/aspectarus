// The publications view: a searchable gallery, and a reader for one paper (?paper=<id>).
import { webUrl } from '@aspectarus/core';
import { ownViewer, requireRecords } from './data.js';
import { showRepo } from './repo-browser.js';
import { renderPublicationGallery } from './viewers/gallery/viewer.js';
import { renderPublication } from './viewers/paper/viewer.js';
import './viewers/gallery/style.css';
import './viewers/paper/style.css';

const pageSize = 48;

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function loadPublications({ entry, url }) {
  const snapshot = webUrl(entry.entrypoints.snapshot, url);
  const [response, viewer] = await Promise.all([fetch(snapshot, { credentials: 'omit' }), ownViewer('gallery')]);
  if (!response.ok) throw new Error(`Could not load the catalog (HTTP ${response.status}).`);
  const records = (await response.text()).split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  await requireRecords(records, { entry, url }, viewer);
  const byId = new Map(records.map(record => [record.id, record]));
  if (byId.size !== records.length) throw new Error('Two publications share an id.');
  return { snapshot, records, byId };
}

export async function showPublications(shard, title) {
  const { snapshot, records, byId } = await loadPublications(shard);
  const content = showRepo(title);

  const search = element('input', { type: 'search', placeholder: 'Title, author, DOI, or PMID' });
  search.setAttribute('aria-label', 'Search publications');
  const status = element('p');
  status.setAttribute('role', 'status');
  const gallery = element('div');
  const more = element('button', { type: 'button', textContent: 'Show more' });
  const catalog = element('section', {}, search, status, gallery, more);

  const back = element('button', { type: 'button', textContent: '← All publications' });
  const details = element('div');
  const pdf = element('div', { className: 'publication-pdf' });
  const reader = element('section', { className: 'publication-reader', hidden: true }, element('div', {}, back, details), pdf);
  content.append(catalog, reader);

  // Papers that can be read here come first.
  const index = [...records].sort((a, b) => Boolean(b.pdf_asset) - Boolean(a.pdf_asset)).map(record => ({
    record,
    terms: [record.title, record.author_citation, record.journal, record.year, record.id,
      record.identifiers.doi, record.identifiers.pmid].join(' ').toLowerCase(),
  }));
  let limit = pageSize;
  function showCatalog() {
    const query = search.value.trim().toLowerCase();
    const matches = index.filter(({ terms }) => terms.includes(query));
    renderPublicationGallery(gallery, {
      rows: matches.slice(0, limit).map(({ record }) => record),
      onOpen: record => openPage(record.id),
    });
    status.textContent = `Showing ${Math.min(limit, matches.length)} of ${matches.length} publications`;
    more.hidden = matches.length <= limit;
  }

  function showPage() {
    const paper = byId.get(new URL(window.location.href).searchParams.get('paper'));
    catalog.hidden = Boolean(paper);
    reader.hidden = !paper;
    if (paper) renderPublication(pdf, { paper, assetsBase: snapshot, detailsContainer: details });
    else pdf.replaceChildren();
  }

  function openPage(id) {
    const link = new URL(window.location.href);
    if (id) link.searchParams.set('paper', id);
    else link.searchParams.delete('paper');
    window.history.pushState(null, '', link);
    showPage();
    if (id) window.scrollTo(0, 0);
  }

  search.addEventListener('input', () => { limit = pageSize; showCatalog(); });
  more.addEventListener('click', () => { limit += pageSize; showCatalog(); });
  back.addEventListener('click', () => openPage());
  window.addEventListener('popstate', showPage);
  showCatalog();
  showPage();
}
