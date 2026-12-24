// Loads what a project pins, and builds links that reopen the app.
import { dependency, namedRefs, requireValid } from '@aspectarus/core';
import { loadEarth, loadSites, requireViewer } from './data.js';

export async function loadScene(config, url, viewerName) {
  requireViewer(config.viewer, viewerName);
  const [viewer, model, ...shards] = await Promise.all([
    dependency(config.viewer, url, 'viewer-3d'),
    dependency(config.model, url, 'object-3d'),
    ...namedRefs(config.shards, 'shards').map(async ([key, ref]) => ({ key, ...await dependency(ref, url, 'db-shard') })),
  ]);
  return { viewer, model, shards };
}

export async function loadGlobeProject(config, url) {
  const { initialCamera } = config;
  requireValid(initialCamera && [initialCamera.lat, initialCamera.lng, initialCamera.altitude].every(Number.isFinite),
    'Invalid initial camera');
  const { viewer, model, shards } = await loadScene(config, url, 'globe');
  const [sites, earth] = await Promise.all([loadSites(shards, viewer), loadEarth(model)]);
  return { ...sites, ...earth, initialCamera, viewer };
}

// A link that reopens the app on another repo or project.
export function appLink(page, repo, id) {
  const link = new URL(page.pathname, page);
  link.searchParams.set('repo', repo);
  if (id) link.searchParams.set('projectId', id);
  return link;
}
