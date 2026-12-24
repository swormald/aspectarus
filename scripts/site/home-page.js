// Writes index.html at the root of a site: the app's page, else the viewer's demo, else a page about the db.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const site = process.argv[2];
const manifest = JSON.parse(readFileSync(join(site, 'manifest.json'), 'utf8'));
const escape = text => text.replace(/[&<>"]/g, character => `&#${character.charCodeAt(0)};`);

function dbPage({ name, description = '', db }) {
  const count = JSON.parse(readFileSync(join(site, db.records), 'utf8')).length;
  const repository = `https://github.com/${process.env.GITHUB_REPOSITORY}`;
  const formats = Object.entries(db.provides)
    .map(([format, schema]) => `<li><a href="${escape(schema)}">${escape(format)}</a></li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(name)}</title>
  <style>
    body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; font: 1rem/1.5 system-ui, sans-serif; color: #453724; background: #F6F5F0; }
    a { color: #3D523D; }
  </style>
</head>
<body>
  <h1>${escape(name)}</h1>
  <p>${escape(description)}</p>
  <p><a href="https://swormald.github.io/aspectarus/?repo=${encodeURIComponent(repository)}">Open in Aspectarus</a></p>
  <ul>
    <li><a href="${escape(db.records)}">${count.toLocaleString('en')} records</a></li>
    <li><a href="${repository}">Repository</a></li>
  </ul>
  <h2>Formats</h2>
  <ul>${formats}</ul>
</body>
</html>
`;
}

const page = manifest.app?.home ?? (existsSync(join(site, 'viewer/index.html')) ? 'viewer/index.html' : undefined);
if (!page && !manifest.db) throw new Error('A repo with only a viewer needs viewer/index.html.');
const html = page
  ? readFileSync(join(site, page), 'utf8').replace('<head>', `<head><base href="${dirname(page)}/">`)
  : dbPage(manifest);
writeFileSync(join(site, 'index.html'), html);
