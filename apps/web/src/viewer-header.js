import { webUrl } from '@aspectarus/core';

function repositoryUrl(url) {
  if (url.hostname === 'raw.githubusercontent.com') {
    const [, owner, repository] = url.pathname.split('/');
    return new URL('https://github.com/' + owner + '/' + repository);
  }
  return new URL('.', url);
}

export function showViewerHeader({ projectTitle, projectUrl, latestProjectUrl, viewer, fallback }) {
  const header = document.querySelector('.panel-header');
  const brand = header.querySelector('.viewer-identity');
  const { entry, url } = viewer;
  const title = entry.displayName || fallback || entry.name;
  brand.querySelector('.viewer-name').textContent = title;

  const link = brand.querySelector('.viewer-brand-link');
  const icon = link.querySelector('img');
  link.href = entry.entrypoints?.site ? webUrl(entry.entrypoints.site, url) : repositoryUrl(url);
  link.setAttribute('aria-label', 'Open ' + title + ' viewer');
  const iconUrl = entry.entrypoints?.icon;
  link.hidden = !iconUrl;
  if (iconUrl) {
    icon.onerror = () => { link.hidden = true; };
    icon.src = webUrl(iconUrl, url);
  }
  brand.hidden = false;

  const menu = header.querySelector('.viewer-project-menu');
  menu.querySelector('summary').textContent = projectTitle;
  menu.querySelector('.viewer-project-link').href = repositoryUrl(projectUrl);
  const latest = menu.querySelector('.viewer-latest-project');
  latest.hidden = !latestProjectUrl;
  if (latestProjectUrl) latest.href = latestProjectUrl;
  menu.querySelector('.viewer-project-actions').append(document.querySelector('#open-repo'));
  menu.hidden = false;
}
