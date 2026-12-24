#!/usr/bin/env node
// Validates an Aspectarus repo: node cli.js [folder]. Run in CI by scripts/validate/action.yml.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { init, parse } from 'es-module-lexer';
import { load, manifestErrors, openPin } from './repo.js';
import { checker, recordErrors } from './validate.js';

const root = resolve(process.argv[2] || '.');
const templateId = '740d842c-23c4-4a9d-85fc-ce9c96686877';
const maxDbBytes = 200 * 1024 * 1024;
const codeFiles = new Set(['.css', '.html', '.js', '.jsx', '.mjs', '.py', '.sh', '.ts', '.tsx', '.wasm']);
const errors = [];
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

async function checkDb({ records: path, provides }) {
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
    console.log(`Checked ${records.length} records.`);
  }
  const all = files('db');
  for (const file of all) if (codeFiles.has(extname(file))) errors.push(`${file}: db/ can't contain code.`);
  if (all.reduce((sum, file) => sum + statSync(join(root, file)).size, 0) > maxDbBytes) errors.push('db/ is larger than 200 MB.');
}

async function checkViewer({ module, stylesheet, icon, accepts }) {
  await loadSchemas('viewer.accepts', accepts);
  mustExist('viewer.stylesheet', stylesheet);
  mustExist('viewer.icon', icon);
  checkPage('viewer/index.html');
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

async function validate() {
  const manifest = await check('manifest.json', () => JSON.parse(read('manifest.json')));
  if (!manifest) return;
  errors.push(...manifestErrors(manifest).map(message => `manifest.json: ${message}`));
  if (errors.length) return;
  if (manifest.id === templateId && process.env.GITHUB_REPOSITORY !== 'swormald/aspectarus-template') {
    errors.push('manifest.json: id is still the template’s. Generate your own with uuidgen.');
  }
  const { db, viewer, app, uses = {} } = manifest;
  if (db) await checkDb(db);
  if (viewer) await checkViewer(viewer);
  if (app) {
    mustExist('app.home', app.home);
    checkPage(app.home);
  }
  await Promise.all(Object.entries(uses).map(([name, pin]) => check(`uses.${name}`, () => openPin(pin))));
}

await validate();
if (errors.length) {
  const escape = text => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  for (const message of errors) console.log(process.env.GITHUB_ACTIONS ? `::error::${escape(message)}` : `✗ ${message}`);
  process.exit(1);
}
console.log('✓ Valid Aspectarus repo.');
