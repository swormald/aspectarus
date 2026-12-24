import { linkRefs, webUrl } from '@aspectarus/core';
import { appLink } from './project.js';
import { createProjectTransitions } from './project-transitions.js';
import { showRepo } from './repo-browser.js';

export function openCollection(config, title, base, page) {
  const content = showRepo(title);
  for (const [label, refs] of [
    ['Projects', linkRefs(config.projects, base)],
    ['Sub-projects', linkRefs(config.subprojects, base)],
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
    link.href = appLink(page, ref.url, ref.repoType === 'project' ? ref.id : undefined);
    link.textContent = ref.name;
    row.append(link);
    list.append(row);
  }
}

export function addProjectNavigation(config, base, page) {
  const panel = document.querySelector('.site-panel');
  const groups = [
    ['Sub-projects', linkRefs(config.subprojects, base)],
    ['Parent projects', linkRefs(config.parents, base)],
    ['Related projects', linkRefs(config.projectLinks, base)],
    ['Databases', linkRefs(config.databases, base, 'db-shard')],
  ].filter(([, refs]) => refs.length).map(([title, refs]) => {
    const group = document.createElement('nav');
    group.className = 'project-links';
    group.setAttribute('aria-label', title);
    const label = document.createElement('strong');
    label.textContent = title;
    const list = document.createElement('ul');
    group.append(label, list);
    if (title === 'Databases') panel.querySelector('.panel-header').after(group);
    else panel.querySelector('.site-card').append(group);
    return { title, group, list, refs };
  });

  const transitions = groups.some(({ title }) => ['Sub-projects', 'Parent projects'].includes(title))
    ? createProjectTransitions(document.querySelector('.map-stage'), ref => appLink(page, ref.url, ref.id))
    : undefined;

  function showPartLinks(partId, records = []) {
    const links = new Map();
    for (const { title, group, list, refs } of groups) {
      const visible = refs.filter(({ from }) => {
        if (!from) return true;
        if (from.partId) return from.partId === partId;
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
