// Lists every public GitHub repo with the aspectarus-repo topic and a valid manifest in dist/directory.json.
import { writeFile } from 'node:fs/promises';
import { manifestErrors } from '@aspectarus/core';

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

const byId = new Map();
// Oldest first, so a copy that kept the original's id cannot replace it.
for (const repo of found.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
  if (repo.is_template) continue;
  const manifest = `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/manifest.json`;
  try {
    const response = await fetch(manifest);
    if (!response.ok) throw new Error(`no manifest.json (HTTP ${response.status})`);
    const entry = await response.json();
    const [error] = manifestErrors(entry);
    if (error) throw new Error(error);
    if (byId.has(entry.id)) throw new Error(`same id as ${byId.get(entry.id).repo}`);
    const { id, repoType, name = repo.name, provides, accepts } = entry;
    byId.set(id, { id, repoType, name, repo: repo.html_url, manifest, provides, accepts });
  } catch (error) {
    console.log(`Skipped ${repo.full_name}: ${error.message}`);
  }
}

const repos = [...byId.values()].sort((a, b) => a.repoType.localeCompare(b.repoType) || a.name.localeCompare(b.name));
await writeFile(new URL('../dist/directory.json', import.meta.url), JSON.stringify({ schemaVersion: 1, repos }, null, 2) + '\n');
console.log(`Listed ${repos.length} repos.`);
