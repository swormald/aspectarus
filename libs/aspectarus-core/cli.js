#!/usr/bin/env node
// Validates an Aspectarus repo: node cli.js [folder]. Run in CI by scripts/validate/action.yml.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { init, parse } from 'es-module-lexer';
import { referenceErrors } from './references.js';
import { fieldOf } from './records.js';
import { load, manifestErrors, openPin } from './repo.js';
import { checker, recordErrors } from './validate.js';

const root = resolve(process.argv[2] || '.');
const templateId = '740d842c-23c4-4a9d-85fc-ce9c96686877';
const maxDbBytes = 200 * 1024 * 1024;
const codeFiles = new Set(['.css', '.html', '.js', '.jsx', '.mjs', '.py', '.sh', '.ts', '.tsx', '.wasm']);
const errors = [];
const warnings = [];
const read = path => readFileSync(join(root, path), 'utf8');

// GitHub limits requests from shared CI runners, so wait and retry before failing a valid repo.
const fetchOnce = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  for (let wait = 2000; ; wait *= 2) {
    const response = await fetchOnce(url, options);
    if ((response.status !== 429 && response.status < 500) || wait > 16000) return response;
    await new Promise(done => setTimeout(done, wait));
  }
};

// Runs a check and records why it failed.
async function check(label, run) {
  try {
    return await run();
  } catch (error) {
    errors.push(`${label}: ${error.message}`);
  }
}

function mustExist(label, path) {
  if (path && !existsSync(join(root, path))) errors.push(`${label}: ${path} does not exist.`);
}

// The workflow adds <base> to the home page, so that links work from the root of the site.
function checkPage(path) {
  if (existsSync(join(root, path)) && !read(path).includes('<head>')) errors.push(`${path}: needs a <head> tag.`);
}

// JSON.parse keeps the last of two equal keys without saying so.
function parseJson(text) {
  const value = JSON.parse(text);
  const objects = [];
  for (const [token, key] of text.matchAll(/("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}]/g)) {
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (key && objects.at(-1).size === objects.at(-1).add(key).size) throw new Error(`${key} is defined twice.`);
  }
  return value;
}

function files(folder) {
  return readdirSync(join(root, folder), { recursive: true }).map(name => join(folder, name))
    .filter(path => statSync(join(root, path)).isFile());
}

async function loadSchemas(label, formats) {
  const schemas = await Promise.all(Object.entries(formats).map(([format, path]) => check(`${label}: ${format}`, async () => {
    const schema = path.startsWith('https:') ? await load(path) : JSON.parse(read(path));
    checker(schema)({}); // Fails if the schema itself is broken.
    return [format, schema];
  })));
  return schemas.filter(Boolean);
}

async function checkDb({ records: path, provides, note = [], details = {} }) {
  const schemas = await loadSchemas('db.provides', provides);
  const records = await check(path, () => JSON.parse(read(path)));
  if (!records) return;
  for (const [format, schema] of schemas) {
    errors.push(...recordErrors(records, schema).map(message => `${path}: ${format}: ${message}`));
  }
  if (Array.isArray(records)) {
    const ids = new Set();
    for (const [index, record] of records.entries()) {
      if (!record?.id) errors.push(`${path}: record ${index + 1} has no id.`);
      else if (ids.has(record.id)) errors.push(`${path}: two records share the id ${record.id}.`);
      else ids.add(record.id);
    }
    for (const field of [...note, ...Object.keys(details)]) {
      if (!records.some(record => fieldOf(record ?? {}, field) !== undefined)) errors.push(`manifest.json: no record has the field ${field}.`);
    }
    console.log(`Checked ${records.length} records.`);
  }
  const all = files('db');
  for (const file of all) if (codeFiles.has(extname(file))) errors.push(`${file}: db/ can't contain code.`);
  if (all.reduce((sum, file) => sum + statSync(join(root, file)).size, 0) > maxDbBytes) errors.push('db/ is larger than 200 MB.');
}

async function checkViewer(name, { module, stylesheet, preview, accepts }) {
  await loadSchemas(`viewers.${name}.accepts`, accepts);
  mustExist(`viewers.${name}.stylesheet`, stylesheet);
  mustExist(`viewers.${name}.preview`, preview);
  await init;
  await check(module, () => {
    const [imports, exports] = parse(read(module));
    if (!exports.some(({ n }) => n === 'mount')) throw new Error('needs to export mount.');
    for (const { n: name, d: position } of imports) {
      if (position !== -2 && name && !name.startsWith('https://')) {
        throw new Error(`imports ${name}. Bundle it, because a viewer is one self-contained file.`);
      }
    }
  });
}

const opposites = { zoomIn: 'zoomOut', zoomOut: 'zoomIn', next: 'previous', previous: 'next', similarTo: 'similarTo' };

async function checkReferences(path, manifest, uses) {
  const links = await check(path, () => parseJson(read(path)));
  if (!links) return;
  const found = referenceErrors(links);
  errors.push(...found.map(message => `${path}: ${message}`));
  if (found.length) return;

  const repos = { ...uses, self: { manifest } };
  const records = {};
  async function recordsOf(name) {
    const { manifest: { db }, url } = repos[name];
    return records[name] ??= name === 'self' ? JSON.parse(read(db.records)) : load(new URL(db.records, url));
  }
  async function checkPlace({ dbs = [], viewer, app, record, part }) {
    const [viewerRepo, viewerName] = viewer?.split('/') ?? [];
    for (const [kind, name] of [...dbs.map(name => ['db', name]), ['viewers', viewerRepo], ['app', app]]) {
      if (!name) continue;
      if (!repos[name]) throw new Error(`${name} is not in uses in manifest.json.`);
      if (!repos[name].manifest[kind]) throw new Error(`${name} has no ${kind}.`);
    }
    const shows = viewer && repos[viewerRepo].manifest.viewers[viewerName];
    if (viewer && !shows) throw new Error(`${viewerRepo} has no viewer ${viewerName}.`);
    for (const name of viewer ? dbs : []) {
      const formats = Object.keys(repos[name].manifest.db.provides);
      if (!formats.some(format => shows.accepts[format])) throw new Error(`${viewer} can't show ${name}.`);
    }
    if (!record || ['*', '+1', '-1'].includes(record)) return;
    const entry = (await Promise.all(dbs.map(recordsOf))).flat().find(({ id }) => id === record);
    if (!entry) throw new Error(`there is no record ${record} in ${dbs.join(', ')}.`);
    if (part && !entry.parts?.some(({ id }) => id === part)) throw new Error(`record ${record} has no part ${part}.`);
  }

  const ids = new Set();
  const place = ({ dbs = [], viewer, app }) => JSON.stringify([[...dbs].sort(), viewer, app]);
  const isId = record => record && !['*', '+1', '-1'].includes(record);
  const same = (left, right) => place(left) === place(right)
    && (!isId(left.record) || !isId(right.record) || left.record === right.record);
  for (const { id, relation, from, to } of links) {
    if (ids.has(id)) errors.push(`${path}: two links share the id ${id}.`);
    ids.add(id);
    await check(`${path}: ${id}: from`, () => checkPlace(from));
    await check(`${path}: ${id}: to`, () => checkPlace(to));
    const back = links.some(link => link.relation === opposites[relation]
      && same(link.from, to) && same(link.to, from));
    if (!back) warnings.push(`${path}: ${id} has no ${opposites[relation]} back.`);
  }
  console.log(`Checked ${links.length} references.`);
}

async function validate() {
  const manifest = await check('manifest.json', () => parseJson(read('manifest.json')));
  if (!manifest) return;
  errors.push(...manifestErrors(manifest).map(message => `manifest.json: ${message}`));
  if (errors.length) return;
  if (manifest.id === templateId && process.env.GITHUB_REPOSITORY !== 'swormald/aspectarus-template') {
    errors.push('manifest.json: id is still the template’s. Generate your own with uuidgen.');
  }
  const { db, viewers = {}, app, references, uses = {} } = manifest;
  if (db) await checkDb(db);
  for (const [name, viewer] of Object.entries(viewers)) await checkViewer(name, viewer);
  if (app) {
    mustExist('app.home', app.home);
    checkPage(app.home);
  }
  const opened = await Promise.all(Object.entries(uses).map(async ([name, pin]) => [name, await check(`uses.${name}`, () => openPin(pin))]));
  if (references && !errors.length) await checkReferences(references, manifest, Object.fromEntries(opened));
}

await validate();
function report(level, mark, messages) {
  const escape = text => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  for (const message of messages) console.log(process.env.GITHUB_ACTIONS ? `::${level}::${escape(message)}` : `${mark} ${message}`);
}
report('warning', '!', warnings);
report('error', '✗', errors);
if (errors.length) {
  process.exit(1);
}
console.log('✓ Valid Aspectarus repo.');
