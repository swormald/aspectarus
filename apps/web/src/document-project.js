import { showViewerHeader } from './viewer-header.js';
import { createProjectTransitions } from './project-transitions.js';
import { dependency, readJson, uuid, webUrl } from '@aspectarus/core';
import { loadEarth, loadSnapshot, requireRecords, requireViewer } from './data.js';

// The viewer that shows an organization's papers, and the one that shows a single paper.
const documentViewers = {
  gallery: async () => (await import('./viewers/gallery/viewer.js')).renderPublicationGallery,
  paper: async () => (await import('./viewers/paper/viewer.js')).renderPublication,
};
const documentStyles = {
  gallery: () => import('./viewers/gallery/style.css'),
  paper: () => import('./viewers/paper/style.css'),
};

async function documentViewer(ref, base, format, name) {
  requireViewer(ref, name);
  const [viewer, render] = await Promise.all([
    dependency(ref, base, 'viewer-document'), documentViewers[name](), documentStyles[name](),
  ]);
  if (!viewer.entry.accepts?.includes(format)) throw new Error('This document viewer does not accept the paper database format.');
  return { render, viewer };
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function sourceLink(label, url) {
  const link = element('a', label);
  link.href = webUrl(url);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export async function openDocumentProject(config, base, page, {
  title, projectUrl, latestProjectUrl, showGlobe,
}) {
  const [{ entry: org, url: orgUrl }, { entry: papers, url: paperUrl }] = await Promise.all([
    dependency(config.shards.organizations, base, 'db-shard'),
    dependency(config.shards.publications, base, 'db-shard'),
  ]);
  if (!org.provides?.includes(config.formats.organizations)
    || !papers.provides?.includes(config.formats.publications)) {
    throw new Error('Unsupported document project data format.');
  }
  const sites = await loadSnapshot({ entry: org, url: orgUrl });
  const sitesById = new Map(sites.map(site => [site.id, site]));
  if (!sites.length || sitesById.size !== sites.length) throw new Error('Invalid research site index.');
  const byOrganization = webUrl(papers.entrypoints.byOrganization, paperUrl);
  const records = webUrl(papers.entrypoints.records, paperUrl);
  const panel = document.querySelector('.site-panel');
  panel.setAttribute('aria-label', 'Research organizations');

  const filters = element('div', '', 'document-filters');
  const diagnosis = element('p', config.population);
  const intervention = element('select');
  intervention.setAttribute('aria-label', 'Intervention');
  const strategies = [...new Set(sites.flatMap(site => site.strategies))].sort();
  intervention.add(new Option('All interventions', ''));
  for (const strategy of strategies) intervention.add(new Option(strategy));
  filters.append(diagnosis, intervention);
  const header = panel.querySelector('.panel-header');
  header.after(filters);

  const gallery = element('section', '', 'document-content');
  gallery.setAttribute('aria-label', 'Research publications');
  const requestedOrg = page.searchParams.get('organization');
  const requestedPaper = page.searchParams.get('paper');
  const scope = sitesById.has(requestedOrg) && requestedPaper ? 'paper'
    : sitesById.has(requestedOrg) && page.searchParams.get('scope') === 'research' ? 'research' : 'world';
  panel.dataset.documentScope = scope;
  const stage = document.querySelector('.map-stage');
  const paperInformation = scope === 'paper' ? element('section', '', 'document-paper-information') : undefined;
  const levelControls = scope !== 'world' ? element('div', '', 'document-level-controls') : undefined;
  const viewerStatus = element('p');
  viewerStatus.setAttribute('role', 'status');
  if (levelControls) filters.append(levelControls, viewerStatus);
  if (paperInformation) {
    paperInformation.setAttribute('aria-label', 'Publication information');
    gallery.setAttribute('aria-label', 'Publication document');
    filters.after(paperInformation);
  }
  const transitions = createProjectTransitions(stage, ref => ref.href, {
    continuousZoom: scope === 'world', upHost: levelControls, downHost: levelControls,
  });
  (scope === 'world' ? document.querySelector('#site-details') : stage).append(gallery);

  let galleryRequest;
  let activeSite;
  let selectedPaper;
  let openingPaper = false;
  let galleryVersion = 0;

  function scopeLink(name, organization, paper) {
    const href = new URL(page);
    href.searchParams.delete('scope');
    href.searchParams.delete('organization');
    href.searchParams.delete('paper');
    if (organization) {
      href.searchParams.set('scope', 'research');
      href.searchParams.set('organization', organization);
    }
    if (paper) href.searchParams.set('paper', paper);
    return { name, href };
  }

  function openPaperRecord(row) {
    if (!row || openingPaper) return;
    openingPaper = true;
    window.location.assign(scopeLink(row.title, activeSite, row.id).href);
  }

  function updateNavigation() {
    const organization = sitesById.get(activeSite);
    if (!organization) return;
    const research = scopeLink(organization.name + ' publications', activeSite);
    const world = scopeLink('world map');
    world.href.searchParams.set('organization', activeSite);
    if (scope === 'world') transitions.update([], [research]);
    if (scope === 'research') transitions.update([world], selectedPaper
      ? [scopeLink(selectedPaper.title, activeSite, selectedPaper.id)] : []);
    if (scope === 'paper') transitions.update([research], []);
  }

  async function showPaper(id) {
    const heading = element('h1', 'Loading paper…');
    paperInformation.replaceChildren(heading);
    try {
      if (!uuid.test(id)) throw new Error('Invalid paper ID.');
      const recordUrl = webUrl(id + '.json', records);
      const [paper, { render, viewer }] = await Promise.all([
        readJson(recordUrl),
        viewerModule,
      ]);
      await requireRecords([paper], { entry: papers, url: paperUrl }, viewer);
      if (paper.id !== id || !paper.organizations.some(org => org.id === activeSite)) {
        throw new Error('Paper is outside this organization.');
      }
      const assetsBase = papers.entrypoints.snapshot ? webUrl(papers.entrypoints.snapshot, paperUrl) : paperUrl;
      paperInformation.replaceChildren();
      render(gallery, { paper, organizations: sitesById, recordUrl, assetsBase, detailsContainer: paperInformation });
    } catch {
      heading.textContent = 'Could not load paper';
      paperInformation.replaceChildren(heading);
    }
  }

  async function selectOrganization(id) {
    activeSite = id;
    selectedPaper = undefined;
    updateNavigation();
    const version = ++galleryVersion;
    if (scope === 'world') {
      const link = element('a', 'Explore publications');
      link.href = scopeLink(sitesById.get(id).name, id).href;
      gallery.replaceChildren(link);
      return;
    }
    if (scope === 'paper') {
      showPaper(requestedPaper);
      return;
    }
    viewerStatus.textContent = 'Loading publications…';
    gallery.replaceChildren();
    try {
      const galleryUrl = webUrl(id + '.json', byOrganization);
      if (!galleryRequest) {
        galleryRequest = readJson(galleryUrl);
        galleryRequest.catch(() => { galleryRequest = undefined; });
      }
      const [rows, { render }] = await Promise.all([galleryRequest, viewerModule]);
      if (version !== galleryVersion) return;
      const filtered = rows.filter(row => !intervention.value || row.strategy === intervention.value);
      viewerStatus.textContent = filtered.length ? '' : 'No publications match this intervention.';
      if (!filtered.length) return;
      render(gallery, { rows: filtered, baseUrl: galleryUrl, onOpen: openPaperRecord, onSelect(row) {
        selectedPaper = row;
        updateNavigation();
      } });
    } catch {
      if (version === galleryVersion) viewerStatus.textContent = 'Could not load publications.';
    }
  }

  function onSelect(id) {
    if (id === activeSite || (scope !== 'world' && id !== requestedOrg)) return;
    selectOrganization(id);
  }
  const viewerModule = scope === 'world' ? undefined : documentViewer(
    config.viewers[scope === 'research' ? 'gallery' : 'paper'], base, config.formats.publications,
    scope === 'research' ? 'gallery' : 'paper',
  );
  if (scope === 'world') {
    onSelect.setZoomReader = read => transitions.setZoomReader(direction => read(direction)
      * (direction === 'down' ? 0.75 : 1));
    requireViewer(config.viewers.world, 'globe');
    const [model, viewer] = await Promise.all([
      dependency(config.model, base, 'object-3d'),
      dependency(config.viewers.world, base, 'viewer-3d'),
    ]);
    showViewerHeader({ projectTitle: title, projectUrl, latestProjectUrl, viewer });
    const earth = { ...await loadEarth(model), initialCamera: config.initialCamera };
    showGlobe({ ...earth, sites, sitesById }, title, onSelect);
    if (sitesById.has(requestedOrg)) {
      document.querySelector(`#site-entries button[data-site-id="${requestedOrg}"]`)?.click();
    }
  } else {
    const view = await viewerModule;
    showViewerHeader({ projectTitle: title, projectUrl, latestProjectUrl, viewer: view.viewer,
      fallback: scope === 'research' ? 'Publications' : 'PDF viewer' });
    const organization = sitesById.get(requestedOrg);
    stage.dataset.documentViewer = scope;
    stage.dataset.ready = '';
    stage.querySelector('.map-loader').hidden = true;
    stage.querySelector('#globe').hidden = true;
    stage.closest('.map').setAttribute('aria-label', scope === 'research' ? 'Publication gallery' : 'Paper viewer');
    document.querySelector('.map-credits').hidden = true;
    document.querySelector('.panel-toggle').hidden = true;
    document.querySelector('#site-details').replaceChildren();
    document.querySelector('#site-name').textContent = organization.name;
    diagnosis.textContent = paperInformation ? organization.name + ' · ' + organization.location : organization.location;
    filters.append(sourceLink('Organization website', organization.website));
    intervention.hidden = scope === 'paper';

    if (scope === 'research') {
      const size = element('select');
      size.setAttribute('aria-label', 'Tile size');
      for (const [label, value] of [['Tile size · Auto', 'auto'], ['Tile size · Compact', 'compact'], ['Tile size · Large', 'large']]) {
        size.add(new Option(label, value));
      }
      size.addEventListener('change', () => { gallery.dataset.tileSize = size.value; });
      intervention.after(size);
      stage.addEventListener('wheel', event => {
        if (!event.metaKey || event.deltaY <= 0 || event.defaultPrevented) return;
        event.preventDefault();
        openPaperRecord(selectedPaper);
      }, { passive: false });
    } else {
      let zoom = 1;
      const adjustZoom = delta => { zoom = Math.min(2, Math.max(0.35, zoom * Math.exp(delta / 500))); };
      transitions.setZoomReader(() => zoom);
      stage.addEventListener('wheel', event => {
        const atBottom = gallery.scrollTop + gallery.clientHeight >= gallery.scrollHeight - 1;
        if (!atBottom || event.deltaY <= 0) return;
        event.preventDefault();
        adjustZoom(event.deltaY);
      }, { passive: false });
      let lastGap;
      function trackPinch(event) {
        const [first, second] = event.touches;
        const gap = event.touches.length === 2
          ? Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
          : undefined;
        if (gap && lastGap) adjustZoom(500 * Math.log(lastGap / gap));
        lastGap = gap;
      }
      for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
        stage.addEventListener(type, trackPinch, { passive: true });
      }
    }
    onSelect(requestedOrg);
  }

  intervention.addEventListener('change', () => {
    const buttons = [...document.querySelectorAll('#site-entries button[data-site-id]')];
    for (const button of buttons) {
      const site = sitesById.get(button.dataset.siteId);
      button.parentElement.hidden = scope === 'world' && Boolean(intervention.value && !site.strategies.includes(intervention.value));
    }
    const matching = buttons.filter(button => !button.parentElement.hidden);
    if (scope === 'world' && !matching.some(button => button.dataset.siteId === activeSite)) {
      matching[0]?.click();
    } else if (scope !== 'paper' && activeSite) {
      selectOrganization(activeSite);
    }
  });

}
