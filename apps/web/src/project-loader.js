const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const sha = /^[\da-f]{40}$/;

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

// The repos were renamed from aspectaris-* to aspectarus-*. Pinned revisions still name the old
// repos, and the old Pages paths only serve HTML redirects, so point old URLs at the renamed repos.
const legacyPages = /^https:\/\/swormald\.github\.io\/aspectaris(?:-app(?=\/|$)|(?=[-/]|$))/;
const legacyRepo = /^(https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/swormald\/)aspectaris(?=[-/.]|$)/;

export function currentUrl(href) {
  return href.replace(legacyPages, 'https://swormald.github.io/aspectarus').replace(legacyRepo, '$1aspectarus');
}

// Data formats were renamed from aspectaris.* to aspectarus.*. Older pinned manifests declare the old IDs.
export function currentFormat(id) {
  return typeof id === 'string' ? id.replace(/^aspectaris\./, 'aspectarus.') : id;
}

export function hasFormat(formats, id) {
  return Array.isArray(formats) && formats.some(format => currentFormat(format) === currentFormat(id));
}

export function webUrl(path, base) {
  requireValid(typeof path === 'string' && path.length, 'Missing URL');
  const url = new URL(currentUrl(new URL(path, base).href));
  requireValid(['http:', 'https:'].includes(url.protocol), 'Expected HTTP or HTTPS URL');
  return url;
}

export async function readJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (HTTP ${response.status})`);
  return response.json();
}

function validateManifest(entry, url, type) {
  requireValid(entry?.schemaVersion === 1 && (!type || entry.repoType === type) && uuid.test(entry.id) && entry.entrypoints,
    `Invalid ${type || 'repository'} manifest at ${url.pathname}`);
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

export async function loadProject(url, supportedViewer, config) {
  requireValid(Array.isArray(config?.shards) && config.shards.length, 'Project has no data shards');
  requireValid(config.viewer?.id === supportedViewer.id && supportedViewer.revisions.includes(config.viewer.revision),
    'This app does not support the project’s viewer revision');
  const { initialCamera } = config;
  requireValid(initialCamera && [initialCamera.lat, initialCamera.lng, initialCamera.altitude].every(Number.isFinite),
    'Invalid initial camera');

  const [earth, viewerSource, ...shards] = await Promise.all([
    dependency(config.earth, url, 'object-3d'),
    dependency(config.viewer, url, 'viewer-3d'),
    ...config.shards.map(ref => dependency(ref, url, 'db-shard')),
  ]);
  return { ...await loadSites(shards, config.shardKeys), ...await loadEarth(earth), initialCamera, viewerSource };
}

export async function loadEarth({ entry, url }) {
  const world = await readJson(webUrl(entry.entrypoints.countries, url));
  requireValid(world?.type === 'Topology' && world.objects?.countries && world.objects.land, 'Invalid Earth geometry');
  return { world, regionsUrl: webUrl(entry.entrypoints.regions, url).href };
}

export async function loadSites(shards, keys = []) {
  const snapshots = await Promise.all(shards.map(({ entry, url }) => readJson(webUrl(entry.entrypoints.snapshot, url))));
  const sitesById = new Map();
  const shardsBySite = new Map();
  for (const [index, snapshot] of snapshots.entries()) {
    requireValid(Array.isArray(snapshot), 'Invalid site snapshot');
    for (const site of snapshot) {
      requireValid(site && uuid.test(site.id) && uuid.test(site.institutionId)
        && ['name', 'location', 'focus', 'type', 'website'].every(key => typeof site[key] === 'string' && site[key].trim())
        && Number.isFinite(site.lat) && Math.abs(site.lat) <= 90
        && Number.isFinite(site.lng) && Math.abs(site.lng) <= 180,
      'Invalid site record');
      webUrl(site.website);
      requireValid(!sitesById.has(site.id), `Duplicate site UUID: ${site.id}`);
      sitesById.set(site.id, site);
      const shard = shards[index];
      if (!shard.entry.entrypoints.recordIndex) {
        requireValid(typeof site.institutionName === 'string' && site.institutionName.trim(),
          `Missing institution name for site ${site.id}`);
      }
      shardsBySite.set(site.id, { shard, key: keys[index] });
    }
  }
  requireValid(sitesById.size, 'Project has no sites');

  const indexes = new Map();
  async function lookupInstitution(siteId) {
    const site = sitesById.get(siteId);
    if (!site) return;
    if (site.institutionName) return { id: site.institutionId, name: site.institutionName };
    const { shard } = shardsBySite.get(siteId);
    if (!indexes.has(shard)) {
      const index = readJson(webUrl(shard.entry.entrypoints.recordIndex, shard.url));
      indexes.set(shard, index);
      index.catch(() => indexes.delete(shard));
    }
    const index = await indexes.get(shard);
    const record = index[site.institutionId];
    requireValid(record?.type === 'institution'
      && record.path === `records/institutions/${site.institutionId}.json`, 'Invalid institution reference');
    const institution = await readJson(webUrl(record.path, shard.url));
    requireValid(institution?.id === site.institutionId && typeof institution.name === 'string', 'Invalid institution record');
    return institution;
  }

  return {
    lookupInstitution,
    projectSources(siteId) {
      const key = shardsBySite.get(siteId)?.key;
      return key ? [{ shard: key, recordId: siteId }] : [];
    },
    sites: [...sitesById.values()],
    sitesById,
  };
}
