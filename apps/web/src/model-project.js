import { dependency, hasFormat, readJson, webUrl } from '@aspectarus/core';
import { requireRecords } from '@aspectarus/db';
import { showRepo } from './repo-browser.js';
import { mountModel } from './model-renderer.js';
import { bindDetailsDrawer, createEntryList } from './site-panel/index.js';

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const statsType = 'aspectarus.part-stats.v1';

export async function loadModelParts({ entry, url }) {
  if (!hasFormat([entry.format], 'aspectarus.glb-parts.v1')) throw new Error('Expected an indexed GLB model.');
  const parts = await readJson(webUrl(entry.entrypoints.parts, url));
  const nodes = new Set();
  const ids = new Set();
  if (!Array.isArray(parts) || !parts.length) throw new Error('The model has no indexed parts.');
  for (const part of parts) {
    if (!part || !uuid.test(part.id) || typeof part.label !== 'string' || !part.label.trim()
      || typeof part.node !== 'string' || !part.node.trim() || nodes.has(part.node) || ids.has(part.id)
      || (part.pickThrough !== undefined && typeof part.pickThrough !== 'boolean')) {
      throw new Error('Invalid or duplicate model part.');
    }
    nodes.add(part.node);
    ids.add(part.id);
  }
  const attribution = entry.entrypoints.attribution
    ? await readJson(webUrl(entry.entrypoints.attribution, url))
    : undefined;
  return { parts, modelUrl: webUrl(entry.entrypoints.model, url), attribution };
}

export async function loadPartStats(sources, viewer) {
  const stats = new Map();
  const snapshots = await Promise.all(sources.map(({ entry, url }) => {
    if (!hasFormat(entry.provides, statsType)) throw new Error('This shard does not provide part stats.');
    return readJson(webUrl(entry.entrypoints.snapshot, url));
  }));
  await Promise.all(snapshots.map((snapshot, index) => requireRecords(snapshot, sources[index], viewer)));
  for (const snapshot of snapshots) {
    if (!Array.isArray(snapshot)) throw new Error('Invalid part stats snapshot.');
    for (const record of snapshot) {
      if (!record || !uuid.test(record.partId) || typeof record.label !== 'string' || stats.has(record.partId)
        || !Array.isArray(record.metrics) || record.metrics.some(metric => !metric
          || typeof metric.label !== 'string' || !Number.isFinite(metric.value)
          || (metric.unit !== undefined && typeof metric.unit !== 'string'))) {
        throw new Error('Invalid or duplicate part stats record.');
      }
      stats.set(record.partId, record);
    }
  }
  return stats;
}

export async function loadModelProject(config, url, supportedViewer) {
  if (config.viewer?.id !== supportedViewer.id || !supportedViewer.revisions.includes(config.viewer.revision)) {
    throw new Error('This model viewer revision is not registered.');
  }
  if (!Array.isArray(config.shards) || (!config.shards.length && config.schemaVersion !== 2)) {
    throw new Error('Missing model stats shard.');
  }
  const [object, viewer, ...shards] = await Promise.all([
    dependency(config.object, url, 'object-3d'),
    dependency(config.viewer, url, 'viewer-3d'),
    ...config.shards.map(ref => dependency(ref, url, 'db-shard')),
  ]);
  if (!hasFormat(viewer.entry.accepts, statsType)) throw new Error('The viewer does not accept part stats.');
  const [geometry, ...datasets] = await Promise.all([
    loadModelParts(object),
    ...shards.map(shard => loadPartStats([shard], viewer)),
  ]);
  const ids = new Set(geometry.parts.map(part => part.id));
  const stats = new Map();
  const projectSources = new Map();
  for (const [index, dataset] of datasets.entries()) {
    for (const [id, record] of dataset) {
      if (!ids.has(id)) {
        if (config.schemaVersion !== 2) throw new Error(`Stats refer to an unknown model part: ${id}`);
        continue;
      }
      const shard = config.shardKeys?.[index];
      if (shard) {
        if (!projectSources.has(id)) projectSources.set(id, []);
        projectSources.get(id).push({ shard, recordId: record.id || record.partId });
      }
      const prior = stats.get(id);
      stats.set(id, prior ? { ...prior, metrics: [...prior.metrics, ...record.metrics] } : record);
    }
  }
  return { ...geometry, stats, projectSources, viewerSource: viewer };
}

export async function showModel({ parts, modelUrl, stats = new Map(), attribution, projectSources }, title, onPartSelect) {
  const container = document.querySelector('#globe');
  const stage = container.parentElement;
  stage.dataset.model = '';
  stage.querySelector('.map-loader').setAttribute('aria-label', 'Loading model');
  document.querySelector('.map').setAttribute('aria-label', 'Interactive 3D model');
  document.querySelector('.site-panel').setAttribute('aria-label', 'Model part details');
  const credits = document.querySelector('.map-credits');
  credits.textContent = title;
  credits.setAttribute('aria-label', 'Model attribution');
  if (attribution) {
    const source = document.createElement('a');
    source.href = webUrl(attribution.release);
    source.textContent = attribution.creator;
    const license = document.createElement('a');
    license.href = webUrl(attribution.licenseUrl);
    license.textContent = attribution.license;
    credits.append(' · ', source, ' · ', license);
  }
  document.querySelector('#rotation-toggle').hidden = true;

  const setPanelExpanded = bindDetailsDrawer();
  const heading = document.querySelector('#site-name');
  heading.textContent = title;
  const detail = document.querySelector('#site-details');
  detail.replaceChildren();
  const selectEntry = createEntryList(
    parts.map(part => ({ id: part.id, name: part.label })),
    stats.size ? 'Model part records' : 'Model structures',
    id => select(id, true),
    parts.length > 30,
  );
  const byId = new Map(parts.map(part => [part.id, part]));
  const toolbar = document.createElement('div');
  toolbar.className = 'model-tools';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Model controls');
  stage.after(toolbar);
  const renderer = await mountModel({ container, modelUrl, parts, toolbar, onSelect: id => select(id, true) });
  onPartSelect?.setZoomReader?.(renderer.zoomRatio);
  select(parts[0].id, false);
  stage.dataset.ready = '';
  stage.querySelector('.map-loader').hidden = true;

  function select(id, expand) {
    if (expand) setPanelExpanded(true);
    selectEntry(id);
    renderer.select(id, { center: expand });
    heading.textContent = byId.get(id).label;
    onPartSelect?.(id, projectSources?.get(id));
    const list = document.createElement('dl');
    for (const metric of stats.get(id)?.metrics || []) {
      const name = document.createElement('dt');
      const value = document.createElement('dd');
      name.textContent = metric.label;
      value.textContent = [metric.value, metric.unit].filter(item => item !== undefined).join(' ');
      list.append(name, value);
    }
    const note = document.createElement('p');
    note.textContent = stats.has(id) ? 'Synthetic demo data' : 'No statistics for this part';
    detail.replaceChildren(list, note);
  }
}

export function showPartStats(stats, title) {
  const content = showRepo(title);
  const table = document.createElement('table');
  table.className = 'repo-table';
  const headings = table.createTHead().insertRow();
  for (const title of ['Model part', 'Metric', 'Value']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    headings.append(cell);
  }
  const body = table.createTBody();
  for (const record of stats.values()) {
    for (const metric of record.metrics) {
      const row = body.insertRow();
      row.insertCell().textContent = record.label;
      row.insertCell().textContent = metric.label;
      row.insertCell().textContent = [metric.value, metric.unit].filter(value => value !== undefined).join(' ');
    }
  }
  content.append(table);
}
