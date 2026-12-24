import { readJson, uuid, webUrl } from '@aspectarus/core';
import { loadSnapshot } from './data.js';
import { loadScene } from './project.js';
import { showRepo } from './repo-browser.js';
import { mountModel } from './viewers/model/model-viewer.js';
import { bindDetailsDrawer, createEntryList } from './site-panel/index.js';

const partsFormat = 'aspectarus.glb-parts.v1';

export async function loadModelParts({ entry, url }) {
  if (entry.format !== partsFormat) throw new Error('Expected an indexed GLB model.');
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

export async function loadPartStats(shard, viewer) {
  const stats = new Map();
  for (const record of await loadSnapshot(shard, viewer)) {
    if (stats.has(record.partId)) throw new Error(`Duplicate stats for part ${record.partId}`);
    stats.set(record.partId, record);
  }
  return stats;
}

export async function loadModelProject(config, url) {
  const { viewer, model, shards } = await loadScene(config, url, 'model');
  const [geometry, ...datasets] = await Promise.all([
    loadModelParts(model),
    ...shards.map(shard => loadPartStats(shard, viewer)),
  ]);
  const ids = new Set(geometry.parts.map(part => part.id));
  const stats = new Map();
  const projectSources = new Map();
  for (const [index, dataset] of datasets.entries()) {
    for (const [id, record] of dataset) {
      if (!ids.has(id)) continue;
      projectSources.set(id, [...(projectSources.get(id) || []), { shard: shards[index].key, recordId: record.id || id }]);
      const prior = stats.get(id);
      stats.set(id, prior ? { ...prior, metrics: [...prior.metrics, ...record.metrics] } : record);
    }
  }
  return { ...geometry, stats, projectSources, viewer };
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
