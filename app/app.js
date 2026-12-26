// Lists the repos in directory.json, or opens the one in ?repo=.
import { githubUrl, openManifest, openStage } from '../v1/core.js';

// Text always goes in as text, never as HTML.
function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const link = (text, href) => element('a', { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' });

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
    const items = repos.filter(matches).map(({ name, description, repo, previews = [] }) => element('li', {},
      element('a', { href: repoLink(repo) },
        element('div', { className: 'previews', hidden: !previews.length }, ...previews.map(src => element('img', { src, alt: '', loading: 'lazy' }))),
        element('strong', { textContent: name }), element('span', { textContent: description ?? '' }))));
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

// Shows a repo on a stage, with a menu of every viewer that fits its records, or a table.
async function showStage(repo, { place, repos, viewers }) {
  const picker = element('select');
  picker.setAttribute('aria-label', 'Viewer');
  const addOption = (value, textContent) => picker.append(element('option', { value, textContent }));
  for (const [value, name] of Object.entries(viewers)) addOption(value, name);
  addOption('', 'Table');
  const view = element('div', { className: 'stage' });
  actions.append(picker);
  show(repo.manifest.name, view);

  const stage = await openStage(view, repo, {
    place,
    repos,
    onChange({ place: { viewer = '' } }) {
      // A link can lead to a viewer that the menu doesn't have yet.
      if (![...picker.options].some(({ value }) => value === viewer)) addOption(viewer, viewer);
      picker.value = viewer;
    },
  });
  picker.addEventListener('change', () => stage.go({ viewer: picker.value || undefined }));
}

// The viewers in a repo that accept one of the formats: { 'name/viewer': 'Viewer name' }.
const viewersFor = (name, { manifest }, formats) => Object.fromEntries(Object.entries(manifest.viewers ?? {})
  .filter(([, { accepts }]) => formats.some(format => format in accepts))
  .map(([key, viewer]) => [`${name}/${key}`, viewer.name]));

async function openAll(entries) {
  const opened = await Promise.allSettled(entries.map(({ manifest }) => openManifest(manifest)));
  return Object.fromEntries(opened.flatMap(({ value }) => value ? [[value.manifest.id, value]] : []));
}

async function showDb(repo) {
  const formats = Object.keys(repo.manifest.db.provides);
  const entries = await directory.catch(() => []);
  const repos = await openAll(entries.filter(({ id, accepts }) => id !== repo.manifest.id && accepts?.some(format => formats.includes(format))));
  const viewers = Object.assign({}, ...Object.entries({ self: repo, ...repos }).map(([name, opened]) => viewersFor(name, opened, formats)));
  return showStage(repo, { repos, viewers, place: { dbs: ['self'], viewer: Object.keys(viewers)[0] } });
}

// Shows a repo's first viewer with the first db in the directory that it accepts.
async function showViewer(repo) {
  const [viewer, { accepts }] = Object.entries(repo.manifest.viewers)[0];
  const db = (await directory).find(({ provides }) => provides?.some(format => format in accepts));
  if (!db) throw new Error('The directory has no db in a format this viewer accepts.');
  return showStage(repo, { repos: await openAll([db]), viewers: viewersFor('self', repo, db.provides), place: { dbs: [db.id], viewer: `self/${viewer}` } });
}

async function start() {
  const input = page.searchParams.get('repo');
  if (!input) return showDirectory();
  const repo = await openManifest(manifestUrl(input));
  const repository = githubUrl(repo.url);
  if (repository) actions.append(link('GitHub', repository));
  if (repo.manifest.app) return showApp(repo);
  if (repo.manifest.db) return showDb(repo);
  if (repo.manifest.viewers) return showViewer(repo);
  return showStage(repo, { viewers: {} });
}

start().catch(error => show('Could not open this repo', element('p', { textContent: error.message })));
