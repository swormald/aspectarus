// Lists every public GitHub repo with the aspectarus-repo topic and a valid manifest in directory.json.
import { readFile, writeFile } from 'node:fs/promises';
import { manifestErrors } from '../libs/aspectarus-core/repo.js';

const headers = { accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const found = [];
for (let page = 1; page <= 10; page += 1) {
  const response = await fetch(`https://api.github.com/search/repositories?q=topic:aspectarus-repo+archived:false&per_page=100&page=${page}`, { headers });
  if (!response.ok) throw new Error(`GitHub search failed (HTTP ${response.status})`);
  const { items } = await response.json();
  found.push(...items);
  if (items.length < 100) break;
}

const own = JSON.parse(await readFile('manifest.json', 'utf8'));
const byId = new Map();
// Oldest first, so a copy that kept the original's id cannot replace it.
for (const repo of found.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
  if (repo.is_template) continue;
  const url = `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/manifest.json`;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`no manifest.json (HTTP ${response.status})`);
    const manifest = await response.json();
    const [error] = manifestErrors(manifest);
    if (error) throw new Error(error);
    if (manifest.id === own.id) continue;
    if (byId.has(manifest.id)) throw new Error(`same id as ${byId.get(manifest.id).repo}`);
    const { id, name, description, db, viewers, app, references } = manifest;
    byId.set(id, {
      id, name, description, repo: repo.html_url, manifest: url,
      provides: db && Object.keys(db.provides),
      accepts: viewers && [...new Set(Object.values(viewers).flatMap(({ accepts }) => Object.keys(accepts)))],
      previews: viewers && Object.values(viewers).map(({ preview }) => new URL(preview, url).href),
      app: app && true,
      references: references && true,
    });
  } catch (error) {
    console.log(`Skipped ${repo.full_name}: ${error.message}`);
  }
}

const repos = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
await writeFile('directory.json', JSON.stringify({ schemaVersion: 1, repos }, null, 2) + '\n');
console.log(`Listed ${repos.length} repos.`);
