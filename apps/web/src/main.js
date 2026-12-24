import lock from '../project-lock.json';
import modelLock from '../model-lock.json';
import { hasFormat, manifest, readJson, readProjectScene, repoManifestUrl, resolveRepoManifest, webUrl } from '@aspectarus/core';
import { loadEarth, loadSites } from '@aspectarus/db';
import { loadProject } from './project.js';
import { showRepo, showTable } from './repo-browser.js';
import { mountGlobe } from './viewer/viewer.js';
import { addProjectNavigation, openCollection } from './project-graph.js';
import { createSitePanel } from './site-panel/index.js';
import { showViewerHeader } from './viewer-header.js';
import './style.css';

const page = new URL(window.location.href);
const status = document.querySelector('#map-status');
const dialog = document.querySelector('#repo-dialog');
const repoInput = document.querySelector('#repo-url');
const viewer = { id: lock.viewer.id, revisions: [lock.viewer.revision, lock.live.previousViewerRevision, lock.live.viewerRevision] };
const modelDemo = new URL(modelLock.liveProject, page);
const demoLink = new URL(page.pathname, page);
demoLink.searchParams.set('repo', modelDemo.href);
document.querySelector('#body-demo-link').href = demoLink.href;
const otManifest = 'https://raw.githubusercontent.com/swormald/aspectarus-project-ot-research/main/manifest.json';
const otProjectId = 'dd435653-e631-50ed-a31b-0c9b63d63520';
document.querySelector('#ot-research-link').href = '?repo=' + encodeURIComponent(otManifest);
document.querySelector('#project-demo-link').href =
  '?repo=https://github.com/swormald/aspectarus-project-demo';
const initialCamera = { lat: 27, lng: -77, altitude: 1.75 };

document.querySelector('#open-repo').addEventListener('click', () => dialog.showModal());
document.querySelector('#close-repo').addEventListener('click', () => dialog.close());
document.querySelector('#repo-form').addEventListener('submit', event => {
  event.preventDefault();
  const next = new URL(page.pathname, page);
  next.searchParams.set('repo', repoInput.value.trim());
  window.location.assign(next);
});

function showStatus(message) {
  status.textContent = message;
  status.hidden = false;
}

function showGlobe({ sites, sitesById, lookupInstitution, projectSources, ...scene }, title, onSelect) {
  function updateSelection(site, expand) {
    showSite(site, expand);
    onSelect?.(site.id, projectSources?.(site.id));
  }
  const focusSite = mountGlobe({
    container: document.querySelector('#globe'),
    sites,
    ...scene,
    showStatus,
    onSiteSelect: id => updateSelection(sitesById.get(id), true),
  });
  onSelect?.setZoomReader?.(direction => direction === 'down'
    ? focusSite.zoomRatio() * (scene.initialCamera.altitude / 0.01)
    : focusSite.zoomRatio());
  let showSite;
  if (sites.length) {
    showSite = createSitePanel(sites, site => {
      updateSelection(site, true);
      focusSite(site.id);
    }, lookupInstitution);
    updateSelection(sites[0], false);
  } else {
    document.querySelector('.panel-toggle').hidden = true;
    document.querySelector('#site-details').hidden = true;
    document.querySelector('#site-name').textContent = title;
  }
}

async function earthScene(url) {
  const entry = await manifest(url, 'object-3d');
  return { ...await loadEarth({ entry, url }), initialCamera };
}

async function openProject(url, entry) {
  const project = entry || await manifest(url, 'project');
  const expectedId = page.searchParams.get('projectId');
  if (expectedId && project.id !== expectedId) throw new Error('Unexpected project UUID.');
  const title = project.name || 'Aspectarus project';
  const configUrl = webUrl(project.entrypoints.project, url);
  const config = await readJson(configUrl, url.href === otManifest ? { cache: 'no-cache' } : undefined);
  if (config.schemaVersion !== undefined && config.schemaVersion !== 2) {
    throw new Error('Unsupported project configuration version.');
  }
  if (config.schemaVersion === 2 && config.kind === 'document-collection') {
    const [{ openDocumentProject }, { documentViewer }] = await Promise.all([
      import('./document-project.js'),
      import('./document-viewers.js'),
    ]);
    let latestProjectUrl;
    if (project.id === otProjectId && url.href !== otManifest) {
      latestProjectUrl = new URL(page);
      latestProjectUrl.searchParams.delete('project');
      latestProjectUrl.searchParams.set('repo', otManifest);
    }
    return openDocumentProject(config, configUrl, page, {
      title, projectUrl: url, latestProjectUrl, showGlobe, globe: viewer, documentViewer,
    });
  }
  if (config.schemaVersion === 2 && config.kind === 'collection') {
    openCollection(config, title, configUrl, page);
    return;
  }
  let onPartSelect;
  if (config.schemaVersion === 2) {
    if (config.kind !== 'scene') throw new Error('Unsupported project kind.');
    if (!['glb-parts-v1', 'globe-v1'].includes(config.renderer)) throw new Error('Unsupported project renderer.');
    const scene = readProjectScene(config, page.searchParams.get('model'));
    config[config.renderer === 'globe-v1' ? 'earth' : 'object'] = scene.model;
    config.shards = scene.shards;
    config.shardKeys = scene.shardKeys;
    onPartSelect = addProjectNavigation(config, scene.selected, configUrl, page);
  }
  if (config.renderer === 'glb-parts-v1') {
    const { loadModelProject, showModel } = await import('./model-project.js');
    const { viewerSource, ...scene } = await loadModelProject(config, configUrl, {
      id: modelLock.viewer.id,
      revisions: [modelLock.viewer.revision, modelLock.liveViewerRevision,
        modelLock.previousRendererRevision, modelLock.rendererRevision],
    });
    showViewerHeader({ projectTitle: title, projectUrl: url, viewer: viewerSource });
    return showModel(scene, title, onPartSelect);
  }
  if (config.renderer && config.renderer !== 'globe-v1') throw new Error(`Unsupported project renderer: ${config.renderer}`);
  const { viewerSource, ...scene } = await loadProject(configUrl, viewer, config);
  showViewerHeader({ projectTitle: title, projectUrl: url, viewer: viewerSource });
  showGlobe(scene, title, onPartSelect);
}

async function start() {
  const input = page.searchParams.get('repo');
  if (!input) {
    const project = page.searchParams.get('project') || lock.live.project;
    const url = new URL(project, page);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Project URLs must use HTTP or HTTPS.');
    await openProject(url);
    return;
  }

  repoInput.value = input;
  const requested = repoManifestUrl(input, page);
  const legacyOt = new URL('./projects/ot-research/manifest.json', page);
  if (requested.origin + requested.pathname === legacyOt.href
    || requested.origin + requested.pathname === 'https://swormald.github.io/aspectarus-project-ot-research/manifest.json') {
    const canonical = new URL(page);
    canonical.searchParams.set('repo', otManifest);
    window.location.replace(canonical);
    return;
  }
  const { entry, url } = await resolveRepoManifest(requested);
  const title = entry.name || entry.repoType;
  document.title = `${title} · Aspectarus`;

  switch (entry.repoType) {
    case 'project':
      await openProject(url, entry);
      break;
    case 'db-shard': {
      if (hasFormat(entry.provides, 'aspectarus.publications.v1')) {
        const { showPublications } = await import('./publications.js');
        await showPublications({ entry, url }, title);
        break;
      }
      if (hasFormat(entry.provides, 'aspectarus.part-stats.v1')) {
        const { loadPartStats, showPartStats } = await import('./model-project.js');
        showPartStats(await loadPartStats([{ entry, url }]), title);
        break;
      }
      if (entry.provides && !hasFormat(entry.provides, 'aspectarus.geo-sites.v1')) {
        throw new Error(`This app has no standalone view for ${entry.provides.join(', ')}.`);
      }
      const data = await loadSites([{ entry, url }]);
      if (page.searchParams.get('view') === 'globe') {
        showGlobe({ ...data, ...await earthScene(new URL(lock.live.earth)) });
      } else {
        const globeUrl = new URL(page);
        globeUrl.searchParams.set('view', 'globe');
        showTable(data, title, globeUrl);
      }
      break;
    }
    case 'object-3d':
      if (hasFormat([entry.format], 'aspectarus.glb-parts.v1')) {
        const { loadModelParts, showModel } = await import('./model-project.js');
        await showModel(await loadModelParts({ entry, url }), title);
        break;
      }
      showGlobe({ ...await earthScene(url), sites: [] }, title);
      break;
    case 'viewer-3d': {
      if (entry.id === modelLock.viewer.id) {
        await openProject(modelDemo);
        break;
      }
      if (entry.id !== viewer.id) throw new Error('This viewer is not registered in Aspectarus.');
      const demoUrl = new URL(lock.live.demoShard);
      const demoShard = await manifest(demoUrl, 'db-shard');
      const data = await loadSites([{ entry: demoShard, url: demoUrl }]);
      showGlobe({ ...data, sites: data.sites.slice(0, 5), ...await earthScene(new URL(lock.live.earth)) });
      break;
    }
    case 'app':
      showRepo(title).textContent = 'Open a project, database, viewer, or Earth assets repo to get started.';
      break;
    default:
      throw new Error(`Unsupported repository type: ${entry.repoType}`);
  }
}

start().catch(error => {
  showRepo('Could not open repository').textContent = error.message;
});
