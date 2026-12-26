// Writes index.html at the root of a site: the app's page, else a page about the repo.
// Only Aspectarus runs viewers, so that page links there.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const site = process.argv[2];
const manifest = JSON.parse(readFileSync(join(site, 'manifest.json'), 'utf8'));
const escape = text => text.replace(/[&<>"]/g, character => `&#${character.charCodeAt(0)};`);

function repoPage({ name, description = '', db, viewers = {}, references }) {
  const files = [[db?.records, 'records'], [references, 'references']].filter(([file]) => file).map(([file, label]) => {
    const count = JSON.parse(readFileSync(join(site, file), 'utf8')).length;
    return `<li><a href="${escape(file)}">${count.toLocaleString('en')} ${label}</a></li>`;
  }).join('');
  const repository = `https://github.com/${process.env.GITHUB_REPOSITORY}`;
  const open = `https://swormald.github.io/aspectarus/?repo=${encodeURIComponent(repository)}`;
  const icon = existsSync(join(site, 'viewer/icon.svg')) ? '<link rel="icon" type="image/svg+xml" href="viewer/icon.svg">' : '';
  const previews = Object.values(viewers)
    .map(({ name, preview }) => `<figure><a href="${escape(open)}"><img src="${escape(preview)}" alt=""></a><figcaption>${escape(name)}</figcaption></figure>`).join('');
  const formats = Object.entries(Object.assign({}, db?.provides, ...Object.values(viewers).map(({ accepts }) => accepts)))
    .map(([format, schema]) => `<li><a href="${escape(schema)}">${escape(format)}</a></li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(name)}</title>
  ${icon}
  <link rel="stylesheet" href="https://swormald.github.io/aspectarus/v1/theme.css">
  <style>
    html { min-height: 100%; background: var(--canvas); }
    body { max-width: 40rem; margin: 3rem auto; padding: 1.5rem; border: 1.5px solid var(--ink); background: var(--paper); }
    h1, h2 { font-size: 1rem; letter-spacing: 0.04em; text-transform: uppercase; }
    a { color: inherit; text-underline-offset: 0.2em; }
    .previews { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: 1rem; }
    figure { margin: 0; }
    img { display: block; width: 100%; border: 1.5px solid var(--ink); }
    figcaption { padding-top: 0.25rem; }
  </style>
</head>
<body>
  <h1>${escape(name)}</h1>
  <p>${escape(description)}</p>
  <p><a href="${escape(open)}">Open in Aspectarus</a></p>
  ${previews && `<div class="previews">${previews}</div>`}
  <ul>
    ${files}
    <li><a href="${repository}">Repository</a></li>
  </ul>
  ${formats && `<h2>Formats</h2><ul>${formats}</ul>`}
</body>
</html>
`;
}

const page = manifest.app?.home;
const html = page
  ? readFileSync(join(site, page), 'utf8').replace('<head>', `<head><base href="${dirname(page)}/">`)
  : repoPage(manifest);
writeFileSync(join(site, 'index.html'), html);
