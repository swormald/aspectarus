import { projectRefs, webUrl } from '@aspectarus/core';
import { appLink } from '@aspectarus/app';
import { createProjectTransitions } from './project-transitions.js';
import { showRepo } from './repo-browser.js';

export function openCollection(config, title, base, page) {
  const content = showRepo(title);
  for (const [label, refs] of [
    ['Projects', projectRefs(config.projects, base)],
    ['Sub-projects', projectRefs(config.subprojects, base)],
  ]) {
    if (!refs.length) continue;
    const heading = document.createElement('h2');
    heading.textContent = label;
    const list = document.createElement('ul');
    fillLinks(list, refs, page);
    content.append(heading, list);
  }
}

function fillLinks(list, refs, page) {
  list.replaceChildren();
  for (const ref of refs) {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = appLink(page, ref.url, ref.id);
    link.textContent = ref.name;
    row.append(link);
    list.append(row);
  }
}

export function addProjectNavigation(config, selected, base, page) {
  const panel = document.querySelector('.site-panel');
  const groups = [
    ['Sub-projects', projectRefs(config.subprojects, base)],
    ['Parent projects', projectRefs(config.parents, base)],
    ['Related projects', projectRefs(config.projectLinks, base)],
  ].filter(([, refs]) => refs.length).map(([title, refs]) => {
    const group = document.createElement('nav');
    group.className = 'project-links';
    group.setAttribute('aria-label', title);
    const label = document.createElement('strong');
    label.textContent = title;
    const list = document.createElement('ul');
    group.append(label, list);
    panel.querySelector('.site-card').append(group);
    return { title, group, list, refs };
  });

  const transitions = groups.some(({ title }) => title !== 'Related projects')
    ? createProjectTransitions(document.querySelector('.map-stage'), ref => appLink(page, ref.url, ref.id))
    : undefined;

  function showPartLinks(partId, records = []) {
    const links = new Map();
    for (const { title, group, list, refs } of groups) {
      const visible = refs.filter(({ from }) => {
        if (!from) return true;
        if (from.model && from.model !== selected) return false;
        if (from.partId) return from.partId === partId;
        if (from.model) return true;
        if (from.shard) return records.some(record => record.shard === from.shard
          && (!from.recordId || record.recordId === from.recordId));
        return false;
      });
      links.set(title, visible);
      fillLinks(list, visible, page);
      group.hidden = !visible.length;
    }
    transitions?.update(links.get('Parent projects') || [], links.get('Sub-projects') || []);
  }
  showPartLinks.setZoomReader = transitions?.setZoomReader;
  showPartLinks();
  return showPartLinks;
}
