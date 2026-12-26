// Shows a place, and lets people move to the places that references.json links it to.
import { loadDb, openUses } from './repo.js';
import { findLinks, loadLinks, sameDbs } from './references.js';
import { mountViewer, themeUrl, viewerOf } from './viewer.js';
import stageCss from './stage.css';

const atEnd = 0.02; // how close to an end of the zoom counts as reaching it
const step = 0.1; // how far one press of an arrow zooms
const maximumBubbles = 3; // at each end of the ruler
const notch = 100; // how far to scroll, in pixels, to get to the next bubble
const pause = 250; // the shortest time between two bubbles, in milliseconds
const opposite = { out: 'in', in: 'out' };
const relations = {
  zoomOut: { area: 'out', label: 'Zoom out to' },
  zoomIn: { area: 'in', label: 'Zoom in to' },
  similarTo: { area: 'swap', label: 'Swap to' },
  previous: { area: 'swap', label: 'Previous:', sign: '‹' },
  next: { area: 'swap', label: 'Next:', sign: '›' },
};

const template = `
  <div class="stage">
    <div class="views"></div>
    <nav class="swap" aria-label="Swap"></nav>
    <div class="scale">
      <nav class="out" aria-label="Zoom out"></nav>
      <div class="zoom" hidden>
        <button type="button" aria-label="Zoom out">^</button>
        <div class="track" role="slider" tabindex="0" aria-label="Zoom" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100"></div>
        <button type="button" aria-label="Zoom in">v</button>
      </div>
      <nav class="in" aria-label="Zoom in"></nav>
    </div>
    <p role="status" hidden></p>
  </div>`;

const clamp = value => Math.min(1, Math.max(0, value));

// Fills container with a repo's stage. place is { dbs, viewer, record, part }, with names from the repo's uses.
// Without one, the stage starts where the first link does. repos adds more repos by name.
// onChange gets { place, records } after every move.
export async function openStage(container, repo, { place: start, repos: more = {}, onChange = () => {} } = {}) {
  const [links, uses] = await Promise.all([loadLinks(repo), openUses(repo)]);
  const repos = { ...uses, ...more, self: repo };
  let place = start ?? links.find(({ from }) => from.dbs && from.viewer)?.from;
  if (!place) throw new Error(`${repo.manifest.name} has no place to start from.`);
  if (place.record === '*') place = { ...place, record: undefined };

  if (![...document.querySelectorAll('link[rel=stylesheet]')].some(({ href }) => href === themeUrl)) {
    document.head.prepend(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: themeUrl }));
  }
  const host = document.createElement('div');
  host.style.cssText = 'position: relative; width: 100%; height: 100%;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${stageCss}</style>${template}`;
  container.append(host);
  const find = selector => root.querySelector(selector);
  const stage = find('.stage');
  const track = find('.track');
  const status = find('[role=status]');

  const loading = {}; // the data of each db, by name
  const views = {}; // where each set of dbs was last looked at, so a swap or a return stays there
  let shown; // { place, viewer, layer, data, test, zooms }
  let turn = 0;
  let picked; // the bubble that scrolling has reached: { area, index }, counted from the ruler
  let scrolled = 0;
  let pickedAt = 0;

  const recordsOf = data => data.flatMap(sets => sets[0].records);
  const kept = (data, record, test) => data.flat().map(set => (
    { ...set, records: set.records.filter(entry => entry.id === record || test(entry)) }));

  function message(text = '') {
    status.textContent = text;
    status.hidden = !text;
  }

  function showZoom() {
    const zoom = views[shown.place.dbs]?.zoom;
    const zooms = shown.zooms && zoom !== undefined;
    find('.zoom').hidden = !zooms;
    stage.toggleAttribute('data-zooms', zooms);
    // A viewer without a zoom is always at both ends.
    for (const [area, away] of [['out', zoom > atEnd], ['in', zoom < 1 - atEnd]]) {
      const nav = find(`.${area}`);
      // Arriving at an end shows its bubbles. Only scrolling on after that picks one.
      if (nav.inert && !away) pickedAt = performance.now();
      nav.inert = zooms && away;
      if (nav.inert && picked?.area === area) pick();
    }
    if (!zooms) return;
    track.style.setProperty('--zoom', zoom);
    track.setAttribute('aria-valuenow', Math.round(zoom * 100));
  }

  // The ruler, with the names that the viewer gives to its zoom from one end to the other.
  function showMarks() {
    const { marks = [] } = views[shown.place.dbs] ?? {};
    track.replaceChildren(document.createElement('u'), ...marks.map((name, index) => {
      const mark = Object.assign(document.createElement('span'), { textContent: name });
      mark.style.top = `${index / (marks.length - 1) * 100}%`;
      return mark;
    }));
  }

  // A viewer without a zoom always has callouts on it, so it's told how much room they take.
  function showInsets() {
    const width = (selector, bubbles = selector) => shown.zooms || !root.querySelector(`${bubbles} button`) ? 0 : find(selector).offsetWidth;
    shown.viewer.setInsets({ left: width('.swap'), right: width('.scale', ':is(.out, .in)') });
  }

  // Marks the bubble that scrolling has reached, and shows it with the ones before it.
  function pick(next) {
    if (Boolean(next) !== Boolean(picked)) shown.viewer.holdScroll(Boolean(next));
    picked = next;
    for (const area of ['out', 'in']) {
      const index = picked?.area === area ? picked.index : -1;
      const buttons = [...find(`.${area}`).children];
      const first = Math.max(0, index - maximumBubbles + 1);
      buttons.forEach((button, position) => {
        button.hidden = position < first || position >= first + maximumBubbles;
        button.toggleAttribute('data-picked', position === index);
      });
      find(`.${area}`).style.setProperty('--bubbles', Math.min(buttons.length, maximumBubbles));
    }
    if (picked) track.setAttribute('aria-valuetext', pickedButton().getAttribute('aria-label'));
    else track.removeAttribute('aria-valuetext');
  }

  const pickedButton = () => find(`.${picked.area}`).children[picked.index];

  // Goes one bubble further out or in. Returns false where there are none, so the view can zoom instead.
  function pickNext(area) {
    if (picked?.area === opposite[area]) {
      pick(picked.index ? { ...picked, index: picked.index - 1 } : undefined);
      return true;
    }
    const nav = find(`.${area}`);
    if (nav.inert || !nav.children.length) return false;
    pick({ area, index: Math.min((picked?.index ?? -1) + 1, nav.children.length - 1) });
    return true;
  }

  // Scrolling zooms out when it goes down, as on any map. In a viewer that doesn't zoom, out is up.
  function scroll(distance) {
    const area = distance > 0 === shown.zooms ? 'out' : 'in';
    if (!picked && (find(`.${area}`).inert || !find(`.${area}`).children.length)) {
      scrolled = 0;
      return false;
    }
    if (Math.sign(distance) !== Math.sign(scrolled)) scrolled = 0;
    scrolled += distance;
    if (Math.abs(scrolled) < notch || performance.now() - pickedAt < pause) return true;
    scrolled = 0;
    pickedAt = performance.now();
    return pickNext(area);
  }

  function zoomTo(zoom) {
    shown.viewer.update({ view: { ...views[shown.place.dbs], zoom: clamp(zoom) } });
  }

  // What a target shows, and the viewer that shows it.
  function names({ dbs, viewer, record }) {
    const viewerName = viewer && viewerOf(repos, viewer).name;
    if (!dbs) return [viewerName];
    const entry = record && sameDbs(dbs, place.dbs) && recordsOf(shown.data).find(({ id }) => id === record);
    const what = entry ? entry.name ?? entry.title ?? record : record ?? dbs.map(name => repos[name].manifest.name).join(', ');
    return [what, viewer === place.viewer ? undefined : viewerName].filter(Boolean);
  }

  function bubble({ label, sign }, target) {
    const button = document.createElement('button');
    const [name, detail] = names(target);
    button.type = 'button';
    button.setAttribute('aria-label', `${label} ${[name, detail].filter(Boolean).join(', ')}`);
    const text = document.createElement('span');
    text.append(Object.assign(document.createElement('strong'), { textContent: name }));
    if (detail) text.append(Object.assign(document.createElement('small'), { textContent: detail }));
    const picture = document.createElement('b');
    picture.append(sign ?? Object.assign(new Image(), { alt: '', src: viewerOf(repos, target.viewer ?? place.viewer).preview }));
    button.append(picture, text);
    button.addEventListener('click', () => go(target));
    return button;
  }

  function showLinks() {
    const bubbles = { out: [], swap: [], in: [] };
    for (const [relation, look] of Object.entries(relations)) {
      const targets = findLinks(links, relation, place, recordsOf(shown.data));
      // A repo's apps are pages of their own, so the stage can't swap to one.
      bubbles[look.area].push(...targets.filter(({ app }) => !app).map(target => bubble(look, target)));
    }
    Object.values(bubbles).flat().forEach((button, index) => {
      button.append(Object.assign(document.createElement('i'), { textContent: index + 1, ariaHidden: 'true' }));
    });
    for (const [area, buttons] of Object.entries(bubbles)) find(`.${area}`).replaceChildren(...buttons);
    pick();
    showMarks();
    showZoom();
    showInsets();
  }

  async function open(next, current) {
    const data = await Promise.all(next.dbs.map(name => {
      if (!repos[name]) throw new Error(`${name} is not in uses.`);
      loading[name] ??= loadDb(repos[name]).catch(error => { delete loading[name]; throw error; });
      return loading[name];
    }));
    if (current !== turn) return;
    // A filter belongs to the records it was made for.
    const test = shown && sameDbs(next.dbs, shown.place.dbs) ? shown.test : () => true;
    const layer = document.createElement('div');
    find('.views').append(layer);
    const opened = { place: next, layer, data, test, zooms: false };
    try {
      opened.viewer = await mountViewer(layer, viewerOf(repos, next.viewer), {
        data: kept(data, next.record, test),
        selected: next.record,
        view: views[next.dbs],
        onSelect: record => {
          if (shown === opened && recordsOf(data).some(({ id }) => id === record)) go({ record, part: undefined });
        },
        onView: view => {
          // An old viewer still reports while the next one loads.
          if (current !== turn && shown !== opened) return;
          opened.zooms = Number.isFinite(view?.zoom);
          views[next.dbs] = opened.zooms ? { ...view, zoom: clamp(view.zoom) } : view;
          if (shown === opened) showZoom();
        },
        onScroll: distance => {
          if (shown === opened) scroll(distance);
        },
      });
    } catch (error) {
      layer.remove();
      throw error;
    }
    if (current !== turn) {
      opened.viewer.destroy();
      layer.remove();
      return;
    }
    // The old viewer stays until the new one is ready.
    shown?.viewer.destroy();
    shown?.layer.remove();
    shown = opened;
    return true;
  }

  // Moves to another place. changes has only the fields of the place that differ.
  async function go(changes) {
    const next = { ...place, ...changes };
    const current = ++turn;
    message();
    if (shown && next.viewer === shown.place.viewer && sameDbs(next.dbs, shown.place.dbs)) {
      shown.viewer.update({ selected: next.record ?? null });
    } else {
      stage.setAttribute('aria-busy', 'true');
      try {
        if (!await open(next, current)) return;
      } catch (error) {
        if (current === turn) message(error.message);
        return;
      } finally {
        if (current === turn) stage.removeAttribute('aria-busy');
      }
    }
    place = next;
    showLinks();
    onChange({ place, records: recordsOf(shown.data) });
  }

  const [outButton, inButton] = root.querySelectorAll('.zoom button');
  const zoomBy = amount => zoomTo(views[shown.place.dbs].zoom + amount);
  const press = area => pickNext(area) || zoomBy(area === 'out' ? -step : step);
  outButton.addEventListener('click', () => press('out'));
  inButton.addEventListener('click', () => press('in'));
  find('.scale').addEventListener('wheel', event => {
    event.preventDefault();
    if (!scroll(event.deltaY) && shown.zooms) zoomBy(-event.deltaY / 1000);
  }, { passive: false });
  track.addEventListener('keydown', event => {
    const area = { ArrowUp: 'out', ArrowLeft: 'out', ArrowDown: 'in', ArrowRight: 'in' }[event.key];
    const end = { Home: 0, End: 1 }[event.key];
    if (area) press(area);
    else if (end !== undefined) zoomTo(end);
    else if (event.key === 'Enter' && picked) pickedButton().click();
    else return;
    event.preventDefault();
  });
  const drag = event => {
    if (event.type === 'pointerdown') track.setPointerCapture(event.pointerId);
    if (!track.hasPointerCapture(event.pointerId)) return;
    const { top, height } = track.getBoundingClientRect();
    zoomTo((event.clientY - top) / height);
  };
  track.addEventListener('pointerdown', drag);
  track.addEventListener('pointermove', drag);

  await go({});
  return {
    go,
    // Shows only the records that pass a test, until the dbs change. The selected record always stays.
    filter(test) {
      if (!shown) return;
      shown.test = test;
      shown.viewer.update({ data: kept(shown.data, place.record, test) });
    },
  };
}
