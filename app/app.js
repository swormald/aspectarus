// Lists the repos in directory.json, or opens the one in ?repo=.
import { createState, githubUrl, loadDb, mountViewer, openManifest, openReferences } from '../v1/core.js';
import { element, link, recordDetails, recordTable } from './dom.js';

const page = new URL(location.href);
const main = document.querySelector('#main');
const actions = document.querySelector('#actions');
document.querySelector('.home').href = page.pathname;

const directory = fetch(new URL('../directory.json', document.baseURI))
  .then(response => response.ok ? response.json() : Promise.reject(new Error('Could not load the directory.')))
  .then(({ repos }) => repos);

function show(title, ...content) {
  document.title = title === 'Aspectarus' ? title : `${title} · Aspectarus`;
  document.querySelector('h1').textContent = title;
  main.replaceChildren(...content);
}

const repoLink = repo => `${page.pathname}?repo=${encodeURIComponent(repo)}`;

// A GitHub repo or a manifest URL -> the manifest URL.
function manifestUrl(input) {
  const url = new URL(input);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Enter a web address.');
  const repo = url.hostname === 'github.com' && url.pathname.match(/^\/([\w-]+\/[\w.-]+?)(\.git)?\/?$/);
  if (repo) return `https://raw.githubusercontent.com/${repo[1]}/HEAD/manifest.json`;
  if (url.pathname.endsWith('/manifest.json')) return url.href;
  throw new Error('Enter the address of a GitHub repo or a manifest.json.');
}

// Where GitHub Pages publishes a repo. An app elsewhere opens at the path in its manifest.
function appUrl({ manifest, url }) {
  const repository = githubUrl(url);
  if (!repository) return new URL(manifest.app.home, url).href;
  const [owner, name] = new URL(repository).pathname.slice(1).split('/');
  const host = `${owner.toLowerCase()}.github.io`;
  return `https://${host}/${name.toLowerCase() === host ? '' : `${name}/`}`;
}

async function showDirectory() {
  const repos = await directory;
  const search = element('input', { type: 'search', placeholder: 'Search repos' });
  search.setAttribute('aria-label', 'Search repos');
  const address = element('input', { name: 'repo', type: 'url', required: true, placeholder: 'https://github.com/owner/repo' });
  address.setAttribute('aria-label', 'GitHub repo or manifest address');
  const form = element('form', { action: page.pathname }, address, element('button', { textContent: 'Open' }));

  const cards = [
    ['Apps', repo => repo.app],
    ['Viewers', repo => repo.accepts],
    ['Dbs', repo => repo.provides],
    ['References', repo => repo.references],
  ].map(([title, matches]) => {
    const items = repos.filter(matches).map(({ name, description, repo }) => element('li', {},
      element('a', { href: repoLink(repo) }, element('strong', { textContent: name }), element('span', { textContent: description ?? '' }))));
    return element('section', { hidden: !items.length }, element('h2', { textContent: title }), element('ul', { className: 'cards' }, ...items));
  });
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    for (const card of main.querySelectorAll('.cards li')) card.hidden = !card.textContent.toLowerCase().includes(query);
  });
  show('Aspectarus', element('div', { className: 'directory' },
    element('p', {}, 'Dbs hold data, viewers show it, and apps combine them. ',
      link('Publish your own', 'https://github.com/swormald/aspectarus#publish-your-own-repo'), '.'),
    element('div', { className: 'tools' }, search, form), ...cards));
}

function showApp(repo) {
  const src = appUrl(repo);
  const frame = element('iframe', { title: repo.manifest.name, className: 'app' });
  frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox');
  frame.src = src;
  actions.append(link('Open on its own page', src));
  show(repo.manifest.name, frame);
}

// Shows records with any viewer that accepts their format, or as a table.
function showData(title, data, viewers) {
  const { records } = data[0];
  const state = createState({ view: viewers.length ? 0 : 'table', selected: undefined });
  const stage = element('div', { className: 'stage' });
  const details = element('aside');
  details.setAttribute('aria-label', 'Selected record');
  const picker = element('select', {},
    ...viewers.map(({ manifest }, index) => element('option', { value: index, textContent: manifest.name })),
    element('option', { value: 'table', textContent: 'Table' }));
  picker.setAttribute('aria-label', 'Viewer');
  picker.addEventListener('change', () => state.set({ view: picker.value }));
  actions.append(picker);
  show(title, element('div', { className: 'data' }, stage, details));

  const byId = new Map(data.flatMap(set => set.records.map(record => [record.id, record])));
  const onSelect = selected => {
    if (byId.has(selected)) state.set({ selected });
  };
  let current;
  state.subscribe(async ({ view, selected }, changes) => {
    if ('selected' in changes) {
      details.replaceChildren(...selected ? recordDetails(byId.get(selected)) : []);
      details.hidden = !selected;
      if (!('view' in changes)) (await current)?.update({ selected });
    }
    if ('view' in changes) {
      stage.replaceChildren();
      const container = element('div', { className: 'view' });
      stage.append(container);
      const viewer = view === 'table' ? recordTable(container, { records, selected, onSelect })
        : mountViewer(container, viewers[view], { data, selected, onSelect });
      current = Promise.resolve(viewer).catch(error => {
        container.replaceChildren(element('p', { textContent: error.message }));
      });
    }
  });
}

async function showDb(repo) {
  const [data, repos] = await Promise.all([loadDb(repo), directory.catch(() => [])]);
  const formats = data.map(({ format }) => format);
  const own = repo.manifest.viewer ? [repo] : [];
  const others = repos.filter(({ id, accepts }) => id !== repo.manifest.id && accepts?.some(format => formats.includes(format)));
  const opened = await Promise.allSettled(others.map(({ manifest }) => openManifest(manifest)));
  showData(repo.manifest.name, data, [...own, ...opened.flatMap(({ value }) => value ?? [])]);
}

// Shows a viewer with the first db in the directory for each format it accepts.
async function showViewer(repo) {
  const repos = await directory;
  const dbs = Object.keys(repo.manifest.viewer.accepts)
    .map(format => repos.find(({ provides }) => provides?.includes(format))).filter(Boolean);
  if (!dbs.length) throw new Error('The directory has no db in a format this viewer accepts.');
  const data = await Promise.all([...new Set(dbs)].map(async ({ manifest }) => loadDb(await openManifest(manifest))));
  showData(repo.manifest.name, data.flat(), [repo]);
}

async function start() {
  const input = page.searchParams.get('repo');
  if (!input) return showDirectory();
  const repo = await openManifest(manifestUrl(input));
  const repository = githubUrl(repo.url);
  if (repository) actions.append(link('GitHub', repository));
  if (repo.manifest.app) return showApp(repo);
  if (repo.manifest.db) return showDb(repo);
  if (repo.manifest.viewer) return showViewer(repo);
  const { links } = await openReferences(repo);
  return showData(repo.manifest.name, [{ records: links }], []);
}

start().catch(error => show('Could not open this repo', element('p', { textContent: error.message })));
