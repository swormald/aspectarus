import lock from '../lock.json';
import { manifest, readJson, repoManifestUrl, resolveRepoManifest, webUrl } from '@aspectarus/core';
import { loadEarth, loadSites, ownViewer } from './data.js';
import { appLink, loadGlobeProject } from './project.js';
import { showRepo, showTable } from './repo-browser.js';
import { mountGlobe } from './viewers/globe/viewer.js';
import { addProjectNavigation, openCollection } from './project-graph.js';
import { createSitePanel } from './site-panel/index.js';
import { showViewerHeader } from './viewer-header.js';
import './style.css';

const page = new URL(window.location.href);
const status = document.querySelector('#map-status');
const dialog = document.querySelector('#repo-dialog');
const repoInput = document.querySelector('#repo-url');
document.querySelector('#body-demo-link').href = appLink(page, lock.bodyDemo);
const otManifest = 'https://raw.githubusercontent.com/swormald/aspectarus-project-ot-research/main/manifest.json';
// This page, showing the current version of the OT project.
function latestOt() {
  const link = new URL(page);
  link.searchParams.set('repo', otManifest);
  return link;
}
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

function showGlobe({ sites, sitesById, projectSources, ...scene }, title, onSelect) {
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
    });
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
  if (config.schemaVersion !== 2) throw new Error('Unsupported project configuration version.');
  if (config.kind === 'document-collection') {
    const { openDocumentProject } = await import('./document-project.js');
    const latestProjectUrl = project.id === otProjectId && url.href !== otManifest ? latestOt() : undefined;
    return openDocumentProject(config, configUrl, page, { title, projectUrl: url, latestProjectUrl, showGlobe });
  }
  if (config.kind === 'collection') {
    openCollection(config, title, configUrl, page);
    return;
  }
  if (config.kind !== 'scene') throw new Error('Unsupported project kind.');
  const onSelect = addProjectNavigation(config, configUrl, page);
  if (config.renderer === 'glb-parts-v1') {
    const { loadModelProject, showModel } = await import('./model-project.js');
    const { viewer, ...scene } = await loadModelProject(config, configUrl);
    showViewerHeader({ projectTitle: title, projectUrl: url, viewer });
    return showModel(scene, title, onSelect);
  }
  if (config.renderer !== 'globe-v1') throw new Error(`Unsupported project renderer: ${config.renderer}`);
  const { viewer, ...scene } = await loadGlobeProject(config, configUrl);
  showViewerHeader({ projectTitle: title, projectUrl: url, viewer });
  showGlobe(scene, title, onSelect);
}

async function start() {
  const input = page.searchParams.get('repo');
  if (!input) {
    await openProject(new URL(lock.home));
    return;
  }

  repoInput.value = input;
  const requested = repoManifestUrl(input, page);
  if (requested.href === 'https://swormald.github.io/aspectarus-project-ot-research/manifest.json') {
    window.location.replace(latestOt());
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
      if (entry.provides?.includes('aspectarus.publications.v1')) {
        const { showPublications } = await import('./publications.js');
        await showPublications({ entry, url }, title);
        break;
      }
      if (entry.provides?.includes('aspectarus.part-stats.v1')) {
        const { loadPartStats, showPartStats } = await import('./model-project.js');
        showPartStats(await loadPartStats({ entry, url }, await ownViewer('model')), title);
        break;
      }
      if (!entry.provides?.includes('aspectarus.geo-sites.v1')) {
        throw new Error(`This app has no standalone view for ${entry.provides?.join(', ') || 'this db'}.`);
      }
      const data = await loadSites([{ entry, url }], await ownViewer('globe'));
      if (page.searchParams.get('view') === 'globe') {
        showGlobe({ ...data, ...await earthScene(new URL(lock.earth)) });
      } else {
        const globeUrl = new URL(page);
        globeUrl.searchParams.set('view', 'globe');
        showTable(data, title, globeUrl);
      }
      break;
    }
    case 'object-3d':
      if (entry.format === 'aspectarus.glb-parts.v1') {
        const { loadModelParts, showModel } = await import('./model-project.js');
        await showModel(await loadModelParts({ entry, url }), title);
        break;
      }
      showGlobe({ ...await earthScene(url), sites: [] }, title);
      break;
    case 'viewer-3d': {
      if (entry.id === lock.viewers.model.id) {
        await openProject(new URL(lock.bodyDemo));
        break;
      }
      if (entry.id !== lock.viewers.globe.id) throw new Error('This viewer is not included in Aspectarus.');
      const url = new URL(lock.demoSites);
      const data = await loadSites([{ entry: await manifest(url, 'db-shard'), url }], await ownViewer('globe'));
      showGlobe({ ...data, sites: data.sites.slice(0, 5), ...await earthScene(new URL(lock.earth)) });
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
