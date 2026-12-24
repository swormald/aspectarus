// Downloads the source of each viewer pinned in lock.json into src/viewers/<name>/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { viewers } = JSON.parse(readFileSync(new URL('../lock.json', import.meta.url), 'utf8'));

await Promise.all(Object.entries(viewers).map(async ([name, { revision, manifest }]) => {
  const folder = fileURLToPath(new URL(`../src/viewers/${name}`, import.meta.url));
  const stamp = `${folder}/.revision`;
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === revision) return;
  const [, owner, repo, pinned] = new URL(manifest).pathname.split('/');
  if (pinned !== revision || !/^[\da-f]{40}$/.test(revision)) throw new Error(`Invalid pin for the ${name} viewer.`);
  const response = await fetch(`https://codeload.github.com/${owner}/${repo}/tar.gz/${revision}`);
  if (!response.ok) throw new Error(`Could not download ${repo} (HTTP ${response.status})`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  execFileSync('tar', ['-xz', '-C', folder, '--strip-components=2', `${repo}-${revision}/src`],
    { input: Buffer.from(await response.arrayBuffer()) });
  writeFileSync(stamp, revision);
}));
