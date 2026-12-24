// @aspectarus/core: manifests, pins, URLs, formats and project.json parsing shared by every repo type.
import manifestSchema from './schema/v1/manifest.schema.json' with { type: 'json' };
import { checker } from './validate.js';

export const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const sha = /^[\da-f]{40}$/;

export function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

export function webUrl(path, base) {
  requireValid(typeof path === 'string' && path.length, 'Missing URL');
  const url = new URL(path, base);
  requireValid(['http:', 'https:'].includes(url.protocol), 'Expected HTTP or HTTPS URL');
  return url;
}

export async function readJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (HTTP ${response.status})`);
  return response.json();
}

export const manifestErrors = checker(manifestSchema);

function validateManifest(entry, url, type) {
  const [error] = manifestErrors(entry);
  requireValid(!error, `Invalid manifest at ${url.pathname}: ${error}`);
  requireValid(!type || entry.repoType === type, `Expected a ${type} manifest at ${url.pathname}, found ${entry.repoType}`);
  return entry;
}

export async function manifest(url, type) {
  return validateManifest(await readJson(url), url, type);
}

export async function resolveRepoManifest(url) {
  const pointer = await readJson(url);
  if (pointer?.repoType !== 'redirect') return { entry: validateManifest(pointer, url), url };

  const { target } = pointer;
  requireValid(pointer.schemaVersion === 1 && uuid.test(target?.id) && sha.test(target?.revision)
    && typeof target.repoType === 'string' && target.repoType !== 'redirect', 'Invalid manifest redirect');
  const resolved = webUrl(target.manifest, url);
  requireValid(resolved.pathname.includes(`/${target.revision}/`), 'Manifest redirect must point to a pinned revision');
  const response = await fetch(resolved, { redirect: 'error', credentials: 'omit' });
  requireValid(response.ok, `Could not load the pinned manifest (HTTP ${response.status})`);
  const entry = validateManifest(await response.json(), resolved, target.repoType);
  requireValid(entry.id === target.id, 'Unexpected manifest UUID');
  return { entry, url: resolved };
}

export async function dependency(ref, parent, type) {
  requireValid(ref?.repoType === type && uuid.test(ref.id) && sha.test(ref.revision), `Invalid ${type} reference`);
  const url = webUrl(ref.manifest, parent);
  requireValid(url.pathname.includes(`/${ref.revision}/`), `Unpinned ${type} manifest URL`);
  const entry = await manifest(url, type);
  requireValid(entry.id === ref.id, `Unexpected ${type} UUID`);
  return { entry, url };
}

// Resolve a GitHub repo, Pages URL or manifest URL to its manifest.
export function repoManifestUrl(input, page) {
  const url = webUrl(input, page);
  if (url.hostname === 'github.com') {
    const match = url.pathname.match(/^\/([\w-]+)\/([\w.-]+)\/?$/);
    if (!match) throw new Error('Enter a GitHub repository URL or a direct manifest URL.');
    const [, owner, repo] = match;
    return new URL(repo.toLowerCase() === owner.toLowerCase() + '.github.io'
      ? `https://${owner}.github.io/manifest.json`
      : `https://${owner}.github.io/${repo.replace(/\.git$/, '')}/manifest.json`);
  }
  if (url.pathname.endsWith('.json')) return url;
  url.pathname = url.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  return new URL('manifest.json', url);
}

// project.json parsing
export function namedRefs(object, label) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw new Error(`Expected named project ${label}.`);
  }
  return Object.entries(object);
}

export function projectRefs(references = [], base) {
  if (!Array.isArray(references)) throw new Error('Expected a list of project references.');
  return references.map(ref => {
    if (!ref || ref.repoType !== 'project' || !uuid.test(ref.id) || typeof ref.name !== 'string') {
      throw new Error('Invalid project reference.');
    }
    const url = webUrl(ref.manifest, base);
    if (ref.revision !== undefined && (!sha.test(ref.revision) || !url.pathname.includes(`/${ref.revision}/`))) {
      throw new Error('Invalid project revision pin.');
    }
    return { ...ref, url };
  });
}
