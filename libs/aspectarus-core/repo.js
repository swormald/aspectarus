// Opens repos and their data. Everything that is loaded is checked first.
import manifestSchema from './schema/v1/manifest.schema.json' with { type: 'json' };
import { checker, recordErrors } from './validate.js';

export const manifestErrors = checker(manifestSchema);

export async function load(url, type = 'json') {
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);
  return response[type]();
}

// Returns { manifest, url }, which the other functions call a repo.
export async function openManifest(url) {
  const manifest = await load(url);
  const [error] = manifestErrors(manifest);
  if (error) throw new Error(`Invalid manifest at ${url}: ${error}`);
  return { manifest, url: String(url) };
}

// Opens one pin from a manifest's uses.
export async function openPin({ id, revision, manifest: url }) {
  if (!url.includes(`/${revision}/`)) throw new Error(`${url} is not at revision ${revision}.`);
  const repo = await openManifest(url);
  if (repo.manifest.id !== id) throw new Error(`${url} has id ${repo.manifest.id}, expected ${id}.`);
  return repo;
}

// Opens every repo in uses: { earth: repo, ... }.
export async function openUses({ manifest }) {
  return Object.fromEntries(await Promise.all(
    Object.entries(manifest.uses ?? {}).map(async ([name, pin]) => [name, await openPin(pin)]),
  ));
}

// Loads a repo's records: one { format, url, records } for each format the db provides.
export async function loadDb({ manifest, url }) {
  if (!manifest.db) throw new Error(`${manifest.name} has no db.`);
  const recordsUrl = new URL(manifest.db.records, url).href;
  const formats = Object.entries(manifest.db.provides);
  const [records, ...schemas] = await Promise.all(
    [recordsUrl, ...formats.map(([, schema]) => new URL(schema, url))].map(source => load(source)),
  );
  return formats.map(([format], index) => {
    const [error] = recordErrors(records, schemas[index], 1);
    if (error) throw new Error(`${manifest.name} does not match ${format}: ${error}`);
    return { format, url: recordsUrl, records };
  });
}

// https://raw.githubusercontent.com/owner/repo/... -> https://github.com/owner/repo
export function githubUrl(url) {
  const { hostname, pathname } = new URL(url);
  if (hostname !== 'raw.githubusercontent.com') return;
  return `https://github.com/${pathname.split('/').slice(1, 3).join('/')}`;
}
