// Loading a project for the viewer revisions this app supports, and links that reopen the app.
import { dependency, requireValid } from '@aspectarus/core';
import { loadEarth, loadSites } from '@aspectarus/db';
import { requireMatch } from '@aspectarus/viewer';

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
  for (const shard of shards) requireMatch(shard, viewerSource);
  return { ...await loadSites(shards, config.shardKeys, viewerSource), ...await loadEarth(earth), initialCamera, viewerSource };
}

// A link that reopens the app on another repo or project.
export function appLink(page, repo, id) {
  const link = new URL(page.pathname, page);
  link.searchParams.set('repo', repo);
  if (id) link.searchParams.set('projectId', id);
  return link;
}
