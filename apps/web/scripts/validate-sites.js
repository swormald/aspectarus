// Validates the site records the published app loads: the live project in
// project-lock.json, each of its pinned db shards, and their snapshots.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { currentUrl } from '../src/project-loader.js';

const read = path => JSON.parse(readFileSync(new URL(path, new URL('../', import.meta.url)), 'utf8'));
// Pinned revisions may still name the old aspectaris-* repos; resolve them as the app does.
async function fetchJson(href, base) {
  const url = new URL(currentUrl(new URL(href, base).href));
  const response = await fetch(url, { redirect: 'error' });
  ok(response.ok, `Could not load ${url.href} (HTTP ${response.status})`);
  return { url, json: await response.json() };
}

const lock = read('project-lock.json');
const ajv = new Ajv({ allErrors: true });
ajv.addFormat('uri', { type: 'string', validate: value => URL.canParse(value) });
const validate = ajv.compile(read('../../data/sites.schema.json'));

const { url: manifestUrl, json: manifest } = await fetchJson(lock.live.project);
const { url: projectUrl, json: project } = await fetchJson(manifest.entrypoints.project, manifestUrl);
const shards = Array.isArray(project.shards) ? project.shards : Object.values(project.shards ?? {});
ok(shards.length, 'The live project has no shards');

const ids = new Set();
for (const shard of shards) {
  ok(shard.manifest.includes(`/${shard.revision}/`), `Unpinned shard: ${shard.manifest}`);
  const { url, json: shardManifest } = await fetchJson(shard.manifest, projectUrl);
  ok(shardManifest.id === shard.id && shardManifest.repoType === 'db-shard', `Unexpected shard at ${url.href}`);
  const { json: sites } = await fetchJson(shardManifest.entrypoints.snapshot, url);
  ok(validate(sites), ajv.errorsText(validate.errors, { separator: '\n', dataVar: 'sites.json' }));
  for (const site of sites) {
    ok(!ids.has(site.id), `Duplicate site UUID: ${site.id}`);
    ids.add(site.id);
  }
}
console.log(`Validated ${ids.size} live site records from ${shards.length} pinned shard(s).`);
