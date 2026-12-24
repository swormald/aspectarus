export function bindDetailsDrawer() {
  const panel = document.querySelector('.site-panel');
  const panelToggle = document.querySelector('.panel-toggle');
  function setPanelExpanded(expanded) {
    panel.toggleAttribute('data-expanded', expanded);
    panelToggle.setAttribute('aria-expanded', String(expanded));
    panelToggle.setAttribute('aria-label', expanded ? 'Hide details' : 'Show details');
  }

  panelToggle.addEventListener('click', () => setPanelExpanded(!panel.hasAttribute('data-expanded')));

  return setPanelExpanded;
}

export function createEntryList(entries, label, onSelect, searchable = false) {
  const list = document.querySelector('#site-entries');
  list.setAttribute('aria-label', label);
  const buttons = new Map();
  for (const { id, name, subtitle } of entries) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.siteId = id;
    button.textContent = name;
    button.setAttribute('aria-pressed', 'false');
    if (subtitle) {
      const context = document.createElement('span');
      context.textContent = subtitle;
      button.append(context);
    }
    button.addEventListener('click', () => onSelect(id));
    buttons.set(id, button);
    row.append(button);
    list.append(row);
  }
  list.parentElement.hidden = !entries.length;
  let search;
  function filter() {
    const query = search.value.trim().toLowerCase();
    for (const button of buttons.values()) {
      button.parentElement.hidden = !button.textContent.toLowerCase().includes(query);
    }
  }
  if (searchable) {
    search = document.createElement('input');
    search.type = 'search';
    search.className = 'site-entry-search';
    search.placeholder = 'Find a structure';
    search.setAttribute('aria-label', 'Find a structure');
    search.addEventListener('input', filter);
    list.parentElement.before(search);
  }

  let selected;
  return id => {
    selected?.setAttribute('aria-pressed', 'false');
    selected = buttons.get(id);
    if (!selected) return;
    selected.setAttribute('aria-pressed', 'true');
    if (search && selected.parentElement.hidden) {
      search.value = '';
      filter();
    }

    const viewport = list.getBoundingClientRect();
    const row = selected.getBoundingClientRect();
    if (viewport.height && row.top < viewport.top) list.scrollTop += row.top - viewport.top;
    else if (viewport.height && row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom;
  };
}

function showReferences(container, sources) {
  container.replaceChildren();
  for (const source of sources || []) {
    if (!URL.canParse(source)) continue;
    const url = new URL(source);
    if (!['http:', 'https:'].includes(url.protocol)) continue;
    const link = document.createElement('a');
    link.href = url.href;
    link.textContent = url.hostname.replace(/^www\./, '');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    container.append(link);
  }
  container.hidden = !container.childElementCount;
  if (!container.hidden) {
    const label = document.createElement('strong');
    label.textContent = 'References';
    container.prepend(label);
  }
}

export function createSitePanel(sites, onSelect) {
  const setPanelExpanded = bindDetailsDrawer();
  const details = {
    name: document.querySelector('#site-name'),
    location: document.querySelector('#site-location'),
    addressRow: document.querySelector('#site-address-row'),
    address: document.querySelector('#site-address'),
    institutionRow: document.querySelector('#site-institution-row'),
    institution: document.querySelector('#site-institution'),
    focus: document.querySelector('#site-focus'),
    type: document.querySelector('#site-type'),
    website: document.querySelector('#site-website'),
    websiteDomain: document.querySelector('#site-website-domain'),
    references: document.querySelector('#site-references'),
  };

  const sitesById = new Map(sites.map(site => [site.id, site]));
  const sortedSites = [...sites].sort((left, right) =>
    left.location.localeCompare(right.location) || left.name.localeCompare(right.name)
  );
  const selectEntry = createEntryList(
    sortedSites.map(({ id, name, location }) => ({ id, name, subtitle: location })),
    'Site records',
    id => onSelect(sitesById.get(id)),
  );

  return function showSite(site, expand) {
    if (expand) setPanelExpanded(true);
    selectEntry(site.id);
    details.name.textContent = site.name;
    details.location.textContent = site.location;
    details.address.textContent = site.address ?? '';
    details.addressRow.hidden = !site.address;
    details.focus.textContent = site.focus;
    details.type.textContent = site.type;
    details.website.href = site.website;
    details.websiteDomain.textContent = new URL(site.website).hostname.replace(/^www\./, '');
    details.website.setAttribute('aria-label', `Visit ${site.name} website (opens in a new tab)`);
    showReferences(details.references, site.sources);
    const { institutionName } = site;
    details.institution.textContent = institutionName ?? '';
    details.institutionRow.hidden = !institutionName || institutionName === site.name;
  };
}
