// Shows a place beside a sidebar with its records, and lets people move to the places that references.json links it to.
import { loadDb, openUses } from './repo.js';
import { findLinks, loadLinks, sameDbs } from './references.js';
import { nameOf } from './records.js';
import { createSidebar, sidebarHtml } from './sidebar.js';
import { createTable } from './table.js';
import { mountViewer, themeUrl, viewerOf } from './viewer.js';
import sidebarCss from './sidebar.css';
import stageCss from './stage.css';

const atEnd = 0.02; // how close to an end of the zoom counts as reaching it
const step = 0.1; // how far one press of an arrow zooms
const maximumBubbles = 3; // at each end of the ruler
const notch = 100; // how far to scroll, in pixels, to get to the next bubble
const pause = 250; // the shortest time between two bubbles, in milliseconds
const rest = 400; // how long scrolling has to stop at an end before it can go on to the next place, in milliseconds
const push = 200; // how far to scroll after that, in pixels
const patience = 1200; // how long a push that stops halfway still counts, in milliseconds
const relations = {
  zoomOut: { area: 'out', label: 'Zoom out to' },
  zoomIn: { area: 'in', label: 'Zoom in to' },
  similarTo: { area: 'swap', label: 'Swap to' },
  previous: { area: 'swap', label: 'Previous:', sign: '‹' },
  next: { area: 'swap', label: 'Next:', sign: '›' },
};

const template = `<div class="frame"><div class="layout">${sidebarHtml}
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
  </div>
</div></div>`;

const timeNow = () => performance.timeOrigin + performance.now(); // the same in the page and in a viewer's frame
const clamp = value => Math.min(1, Math.max(0, value));

// Fills container with a repo's stage and sidebar. place is { dbs, viewer, record, part }, with names from the repo's uses.
// Without one, the stage starts where the first link does. Without a viewer in it, the records are in a table.
// repos adds more repos by name. header is an element for the top of the sidebar, and search the text to start with.
// onChange gets { place, records, search } after every move.
export async function openStage(container, repo, { place: start, repos: more = {}, header, search, onChange = () => {} } = {}) {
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
  root.innerHTML = `<style>${stageCss}${sidebarCss}</style>${template}`;
  if (header) {
    header.slot = 'header';
    host.append(header);
  }
  container.append(host);
  const find = selector => root.querySelector(selector);
  const stage = find('.stage');
  const track = find('.track');
  const status = find('.stage > [role=status]');

  const loading = {}; // the data of each db, by name
  const views = {}; // where each set of dbs was last looked at, so a swap or a return stays there
  let shown; // { place, viewer, layer, data, test, zooms }
  let turn = 0;
  let picked; // the marked bubble: { area, index }, counted from the ruler
  let firsts = { out: 0, in: 0 }; // the first bubble that shows in each area
  let scrolled = 0;
  let pickedAt = 0;
  let pushed = 0; // how far scrolling has gone on past an end
  let pushEnd; // the timer that forgets it
  let restedFrom = 0; // when scrolling last stopped, or an end or a place was reached
  let pointer = ''; // where the pointer last was over the bubbles

  const sidebar = createSidebar(root, {
    search,
    onSelect: (record, part) => go({ record, part }),
    onSearch: () => {
      showRecords();
      change();
    },
  });
  const change = () => onChange({ place, records: recordsOf(shown.data), search: sidebar.search });

  const recordsOf = data => data.flatMap(sets => sets[0].records);
  const kept = (data, record, test) => data.flat().map(set => (
    { ...set, records: set.records.filter(entry => entry.id === record || test(entry)) }));

  // Shows the records that pass both the app's test and the search.
  const passes = test => record => test(record) && sidebar.matches(record);
  function showRecords() {
    if (!shown) return;
    const test = passes(shown.test);
    shown.viewer.update({ data: kept(shown.data, place.record, test) });
    sidebar.filter(test);
  }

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
      if (nav.inert && !away) restedFrom = timeNow();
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

  // Marks one of the bubbles by the ruler, and shows it. Without an index, none is marked.
  function pick(area, index) {
    clearTimeout(pushEnd);
    pushed = 0;
    picked = area && { area, index };
    for (const [side, first] of Object.entries(firsts)) {
      const buttons = [...find(`.${side}`).children];
      if (side === area) firsts[side] = Math.min(index, Math.max(first, index - maximumBubbles + 1));
      buttons.forEach((button, position) => {
        button.hidden = position < firsts[side] || position >= firsts[side] + maximumBubbles;
        button.toggleAttribute('data-picked', side === area && position === index);
      });
      find(`.${side}`).style.setProperty('--bubbles', Math.min(buttons.length, maximumBubbles));
    }
  }

  // Scrolling over the bubbles goes round them, in the direction that it scrolls.
  function rotate(area, distance) {
    if (Math.sign(distance) !== Math.sign(scrolled)) scrolled = 0;
    scrolled += distance;
    if (Math.abs(scrolled) < notch || performance.now() - pickedAt < pause) return;
    // The first bubble is the one by the ruler, so above it they count up.
    const onward = scrolled > 0 === (area === 'in') ? 1 : -1;
    const { length } = find(`.${area}`).children;
    scrolled = 0;
    pickedAt = performance.now();
    pick(area, picked ? (picked.index + onward + length) % length : 0);
  }

  // Scrolling that stops at an end and then goes on opens the first bubble there. It's marked on the way.
  // Scrolling zooms out when it goes down, as on any map. Text that scrolls starts at its top, so there out is up.
  // time is when it was scrolled, because a busy page hears of it later.
  function scrollOn({ distance, time, text = false }) {
    const rested = time - restedFrom > rest;
    restedFrom = Math.max(restedFrom, time);
    if (stage.hasAttribute('aria-busy')) return;
    const area = distance > 0 === (shown.zooms || !text) ? 'out' : 'in';
    const nav = find(`.${area}`);
    if (!distance || nav.inert || !nav.children.length || (pushed && picked.area !== area)) {
      if (pushed) pick();
      return;
    }
    if (!pushed && !rested) return;
    const total = pushed + Math.abs(distance);
    if (total >= push) {
      nav.children[0].click();
      return;
    }
    pick(area, 0);
    pushed = total;
    pushEnd = setTimeout(pick, patience);
  }

  function zoomTo(zoom) {
    shown.viewer.update({ view: { ...views[shown.place.dbs], zoom: clamp(zoom) } });
  }

  // What a target shows, and the viewer that shows it.
  function names({ dbs, viewer, record }) {
    const viewerName = viewer && viewerOf(repos, viewer).name;
    if (!dbs) return [viewerName];
    const entry = record && sameDbs(dbs, place.dbs) && recordsOf(shown.data).find(({ id }) => id === record);
    const what = entry ? nameOf(entry) : record ?? dbs.map(name => repos[name].manifest.name).join(', ');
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
    const viewer = target.viewer ?? place.viewer;
    picture.append(sign ?? (viewer ? Object.assign(new Image(), { alt: '', src: viewerOf(repos, viewer).preview }) : '≡'));
    button.append(picture, text);
    // After scrolling, the marked bubble can be another one than the one under the pointer.
    button.addEventListener('click', event => {
      const marked = event.detail && picked && find(`.${picked.area}`).children[picked.index];
      if (marked && marked !== button) marked.click();
      else go(target);
    });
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
    firsts = { out: 0, in: 0 };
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
    const same = shown && sameDbs(next.dbs, shown.place.dbs);
    const test = same ? shown.test : () => true;
    const layer = document.createElement('div');
    find('.views').append(layer);
    const opened = { place: next, layer, data, test, zooms: false };
    try {
      const options = {
        data: kept(data, next.record, same || !shown ? passes(test) : test),
        selected: next.record,
        part: next.part,
        view: views[next.dbs],
        onSelect: (record, part) => {
          if (!recordsOf(data).some(({ id }) => id === record)) return;
          if (shown === opened) go({ record, part });
          // A viewer that always shows a record says which one while it opens.
          else if (!next.record) opened.place = { ...next, record, part };
        },
        onView: view => {
          // An old viewer still reports while the next one loads.
          if (current !== turn && shown !== opened) return;
          opened.zooms = Number.isFinite(view?.zoom);
          views[next.dbs] = opened.zooms ? { ...view, zoom: clamp(view.zoom) } : view;
          if (shown === opened) showZoom();
        },
        onScroll: scroll => {
          if (shown === opened) scrollOn(scroll);
        },
      };
      opened.viewer = next.viewer ? await mountViewer(layer, viewerOf(repos, next.viewer), options) : createTable(layer, options);
    } catch (error) {
      layer.remove();
      throw error;
    }
    if (current !== turn) {
      opened.viewer.destroy();
      layer.remove();
      return;
    }
    if (!same) sidebar.fill(next.dbs.map((name, index) => ({ manifest: repos[name].manifest, records: data[index][0].records })), shown ? '' : sidebar.search);
    sidebar.filter(passes(test));
    // The old viewer stays until the new one is ready.
    shown?.viewer.destroy();
    shown?.layer.remove();
    shown = opened;
    restedFrom = timeNow();
    return true;
  }

  // Moves to another place. changes has only the fields of the place that differ.
  async function go(changes) {
    let next = { ...place, ...changes };
    const current = ++turn;
    message();
    if (shown && next.viewer === shown.place.viewer && sameDbs(next.dbs, shown.place.dbs)) {
      shown.viewer.update({ selected: next.record ?? null, part: next.part ?? null });
    } else {
      stage.setAttribute('aria-busy', 'true');
      try {
        if (!await open(next, current)) return;
        next = shown.place;
      } catch (error) {
        if (current === turn) message(error.message);
        return;
      } finally {
        if (current === turn) stage.removeAttribute('aria-busy');
      }
    }
    place = next;
    sidebar.select(place);
    showLinks();
    change();
  }

  const [outButton, inButton] = root.querySelectorAll('.zoom button');
  const zoomBy = amount => zoomTo(views[shown.place.dbs].zoom + amount);
  outButton.addEventListener('click', () => zoomBy(-step));
  inButton.addEventListener('click', () => zoomBy(step));
  const distanceOf = ({ deltaY, deltaMode }) => deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? innerHeight : 1);
  find('.zoom').addEventListener('wheel', event => {
    event.preventDefault();
    scrollOn({ distance: distanceOf(event), time: performance.timeOrigin + event.timeStamp });
    zoomBy(-distanceOf(event) / 1000);
  }, { passive: false });
  for (const area of ['out', 'in']) {
    const nav = find(`.${area}`);
    nav.addEventListener('pointerover', event => {
      const index = [...nav.children].indexOf(event.target.closest('button'));
      // Bubbles that move under a pointer that stays still don't count.
      const now = `${event.clientX} ${event.clientY}`;
      if (index >= 0 && now !== pointer) pick(area, index);
      pointer = now;
    });
    nav.addEventListener('pointermove', event => { pointer = `${event.clientX} ${event.clientY}`; });
    nav.addEventListener('pointerleave', () => {
      pointer = '';
      pick();
    });
    nav.addEventListener('wheel', event => {
      event.preventDefault();
      rotate(area, distanceOf(event));
    }, { passive: false });
  }
  track.addEventListener('keydown', event => {
    const amount = { ArrowUp: -step, ArrowLeft: -step, ArrowDown: step, ArrowRight: step }[event.key];
    const end = { Home: 0, End: 1 }[event.key];
    if (amount) zoomBy(amount);
    else if (end !== undefined) zoomTo(end);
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
      showRecords();
    },
  };
}
