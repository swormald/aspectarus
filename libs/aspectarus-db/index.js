// @aspectarus/db: loaders for db shards and the Earth geometry they sit on.
import { currentFormat, readJson, requireValid, uuid, webUrl } from '@aspectarus/core';
import { recordErrors } from '@aspectarus/core/validate';

// Check records against the schema of each format their shard provides. The viewer's schema wins if it
// names one, since the viewer is what breaks on bad data. Older pinned manifests name none and are skipped.
export async function requireRecords(records, shard, viewer) {
  await Promise.all((shard.entry.provides || []).map(currentFormat).map(async format => {
    const source = [viewer, shard].find(repo => repo?.entry.schemas?.[format]);
    if (!source) return;
    const [error] = recordErrors(records, await readJson(webUrl(source.entry.schemas[format], source.url)), 1);
    requireValid(!error, `${shard.entry.name || 'Data'} does not match ${format}: ${error}`);
  }));
}

export async function loadEarth({ entry, url }) {
  const world = await readJson(webUrl(entry.entrypoints.countries, url));
  requireValid(world?.type === 'Topology' && world.objects?.countries && world.objects.land, 'Invalid Earth geometry');
  return { world, regionsUrl: webUrl(entry.entrypoints.regions, url).href };
}

export async function loadSites(shards, keys = [], viewer) {
  const snapshots = await Promise.all(shards.map(({ entry, url }) => readJson(webUrl(entry.entrypoints.snapshot, url))));
  await Promise.all(snapshots.map((snapshot, index) => requireRecords(snapshot, shards[index], viewer)));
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
