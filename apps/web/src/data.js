// Loads and checks the data that viewers show.
import { dependency, readJson, requireValid, webUrl } from '@aspectarus/core';
import { recordErrors } from '@aspectarus/core/validate';
import lock from '../lock.json';

// The app runs its own copy of each viewer, so a project may pin any revision of one.
export function requireViewer(ref, name) {
  requireValid(ref?.id === lock.viewers[name].id, 'This app does not include the project’s viewer.');
}

export const ownViewer = name => dependency(lock.viewers[name], window.location.href, lock.viewers[name].repoType);

// Check records against the schema of each format their shard provides. The viewer's schema wins if it
// names one, since the viewer is what breaks on bad data.
export async function requireRecords(records, shard, viewer) {
  const name = shard.entry.name || 'This db';
  requireValid(shard.entry.provides, `${name} does not say which formats it provides.`);
  await Promise.all(shard.entry.provides.map(async format => {
    const source = [viewer, shard].find(repo => repo?.entry.schemas?.[format]);
    requireValid(source, `${name} has no schema for ${format}.`);
    const [error] = recordErrors(records, await readJson(webUrl(source.entry.schemas[format], source.url)), 1);
    requireValid(!error, `${name} does not match ${format}: ${error}`);
  }));
}

export async function loadSnapshot(shard, viewer) {
  if (viewer) {
    const { accepts = [] } = viewer.entry;
    const { provides = [] } = shard.entry;
    requireValid(provides.some(format => accepts.includes(format)),
      `${viewer.entry.name} accepts ${accepts.join(', ')}, but ${shard.entry.name || 'the db'} provides ${provides.join(', ') || 'nothing'}.`);
  }
  const records = await readJson(webUrl(shard.entry.entrypoints.snapshot, shard.url));
  await requireRecords(records, shard, viewer);
  return records;
}

export async function loadEarth({ entry, url }) {
  const world = await readJson(webUrl(entry.entrypoints.countries, url));
  requireValid(world?.type === 'Topology' && world.objects?.countries && world.objects.land, 'Invalid Earth geometry');
  return { world, regionsUrl: webUrl(entry.entrypoints.regions, url).href };
}

export async function loadSites(shards, viewer) {
  const snapshots = await Promise.all(shards.map(shard => loadSnapshot(shard, viewer)));
  const sitesById = new Map();
  const sources = new Map();
  for (const [index, snapshot] of snapshots.entries()) {
    for (const site of snapshot) {
      webUrl(site.website);
      requireValid(!sitesById.has(site.id), `Duplicate site UUID: ${site.id}`);
      sitesById.set(site.id, site);
      sources.set(site.id, [{ shard: shards[index].key, recordId: site.id }]);
    }
  }
  requireValid(sitesById.size, 'Project has no sites');
  return { sites: [...sitesById.values()], sitesById, projectSources: id => sources.get(id) };
}
