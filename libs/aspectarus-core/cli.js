#!/usr/bin/env node
// Validates an Aspectarus repo: node cli.js [folder]. Run in CI by scripts/validate/action.yml.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dependency, manifestErrors, sha } from './index.js';
import { checker, recordErrors } from './validate.js';

const root = resolve(process.argv[2] || '.');
const templateId = '740d842c-23c4-4a9d-85fc-ce9c96686877';
const maxDataBytes = 200 * 1024 * 1024;
const errors = [];
const isUrl = path => /^https?:/.test(path);
const readFile = path => JSON.parse(readFileSync(join(root, path), 'utf8'));

// GitHub limits requests from shared CI runners, so wait and retry before failing a valid repo.
const fetchOnce = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  for (let wait = 2000; ; wait *= 2) {
    const response = await fetchOnce(url, options);
    if ((response.status !== 429 && response.status < 500) || wait > 16000) return response;
    await new Promise(done => setTimeout(done, wait));
  }
};

function attempt(label, run) {
  try {
    return run();
  } catch (error) {
    errors.push(`${label}: ${error.message}`);
  }
}

async function readSchema(format, path) {
  try {
    if (!isUrl(path)) return readFile(path);
    if (!path.split('/').some(part => sha.test(part))) throw new Error('A schema URL must contain a full commit SHA.');
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    errors.push(`Schema for ${format} (${path}): ${error.message}`);
  }
}

function readRecords({ snapshot, records }) {
  if (snapshot?.endsWith('.jsonl')) {
    return readFileSync(join(root, snapshot), 'utf8').split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
  }
  if (snapshot) return readFile(snapshot);
  if (records) return readdirSync(join(root, records)).filter(name => name.endsWith('.json')).sort().map(name => readFile(join(records, name)));
  throw new Error('A db needs a snapshot or records entrypoint.');
}

function bytes(path) {
  const stat = statSync(path);
  return stat.isDirectory() ? readdirSync(path).reduce((sum, name) => sum + bytes(join(path, name)), 0) : stat.size;
}

// Every { id, repoType, revision, manifest } object in a project configuration.
function pins(value) {
  if (!value || typeof value !== 'object') return [];
  return [...(value.revision && value.manifest ? [value] : []), ...Object.values(value).flatMap(pins)];
}

async function validate() {
  const manifest = attempt('manifest.json', () => readFile('manifest.json'));
  if (!manifest) return;
  errors.push(...manifestErrors(manifest).map(message => `manifest.json: ${message}`));
  if (errors.length) return;

  const { repoType, entrypoints, schemas = {} } = manifest;
  if (!manifest.name) errors.push('manifest.json: name is missing.');
  if (manifest.id === templateId && process.env.GITHUB_REPOSITORY !== 'swormald/aspectarus-template') {
    errors.push('manifest.json: id is still the template’s. Generate your own with uuidgen.');
  }
  // App and viewer entrypoints can be build output, so only check the types that publish files as they are.
  if (['project', 'db-shard', 'object-3d'].includes(repoType)) {
    for (const [name, path] of Object.entries(entrypoints)) {
      if (!isUrl(path) && !existsSync(join(root, path))) errors.push(`entrypoints.${name}: ${path} does not exist.`);
    }
  }

  const formats = { 'db-shard': 'provides', 'viewer-3d': 'accepts', 'viewer-document': 'accepts' }[repoType];
  if (formats && !manifest[formats]) errors.push(`manifest.json: a ${repoType} needs ${formats}.`);
  const loaded = [];
  for (const format of (formats && manifest[formats]) || []) {
    if (!schemas[format]) {
      errors.push(`manifest.json: schemas has no entry for ${format}.`);
      continue;
    }
    const schema = await readSchema(format, schemas[format]);
    if (schema) loaded.push([format, schema]);
  }
  for (const [format, schema] of loaded) attempt(`Schema for ${format}`, () => checker(schema)({}));
  if (errors.length) return;

  if (repoType === 'db-shard') {
    const records = attempt('Data', () => readRecords(entrypoints));
    if (!records) return;
    for (const [format, schema] of loaded) {
      errors.push(...recordErrors(records, schema).map(message => `${format}: ${message}`));
    }
    if (Array.isArray(records)) {
      const ids = records.map(record => record?.id).filter(Boolean);
      const seen = new Set();
      const duplicate = ids.find(id => seen.size === seen.add(id).size);
      if (duplicate) errors.push(`Two records share the id ${duplicate}.`);
      console.log(`Checked ${records.length} records.`);
    }
    if (existsSync(join(root, 'data')) && bytes(join(root, 'data')) > maxDataBytes) errors.push('data/ is larger than 200 MB.');
  }

  if (repoType === 'project') {
    const project = attempt('project.json', () => readFile(entrypoints.project));
    const refs = pins(project);
    await Promise.all(refs.map(ref => dependency(ref, 'https://github.com/', ref.repoType)
      .catch(error => errors.push(`${entrypoints.project}: ${ref.name || ref.manifest}: ${error.message}`))));
    console.log(`Checked ${refs.length} pinned references.`);
  }
}

await validate();
if (errors.length) {
  for (const message of errors) console.log(process.env.GITHUB_ACTIONS ? `::error::${message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}` : `✗ ${message}`);
  process.exit(1);
}
console.log('✓ Valid Aspectarus repo.');
