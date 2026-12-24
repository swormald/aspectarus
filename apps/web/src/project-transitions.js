import { hasFormat, webUrl } from '@aspectarus/core';

const preloadLimit = 8 * 1024 * 1024;

async function warmProject(ref, signal, budget) {
  if (navigator.connection?.saveData) return;
  const options = { signal, cache: 'force-cache' };
  async function read(url, ceiling) {
    const response = await fetch(url, options);
    if (!response.ok || !response.body) throw new Error('Unavailable project resource.');
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return new Blob(chunks);
        bytes += value.byteLength;
        budget.remaining -= value.byteLength;
        if (budget.remaining < 0 || bytes > ceiling) throw new Error('Preload budget exceeded.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
  }
  const json = async url => JSON.parse(await (await read(url, 1024 * 1024)).text());
  let manifestUrl = ref.url;
  let entry = await json(manifestUrl);
  if (entry.repoType === 'redirect') {
    const { target } = entry;
    if (target?.id !== ref.id || target.repoType !== 'project' || !/^[a-f0-9]{40}$/.test(target.revision)) return;
    manifestUrl = webUrl(target.manifest, manifestUrl);
    if (!manifestUrl.pathname.includes(`/${target.revision}/`)) return;
    entry = await json(manifestUrl);
  }
  if (entry.id !== ref.id || entry.repoType !== 'project') return;
  const configUrl = webUrl(entry.entrypoints.project, manifestUrl);
  const config = await json(configUrl);
  if (!config.model) return;
  const modelUrl = webUrl(config.model.manifest, configUrl);
  const model = await json(modelUrl);
  if (model.id !== config.model.id || !hasFormat([model.format], 'aspectarus.glb-parts.v1')) return;
  await json(webUrl(model.entrypoints.parts, modelUrl));
  const asset = webUrl(model.entrypoints.model, modelUrl);
  const head = await fetch(asset, { ...options, method: 'HEAD' });
  const size = Number(head.headers.get('content-length'));
  if (head.ok && size > 0 && size <= budget.remaining) await read(asset, size);
}

export function createProjectTransitions(stage, appLink, { continuousZoom = false, upHost, downHost } = {}) {
  const controls = {};
  const prompt = document.createElement('a');
  prompt.className = 'project-zoom-prompt';
  prompt.hidden = true;
  stage.after(prompt);

  for (const [direction, label] of [['up', 'Parent project'], ['down', 'Subproject']]) {
    const control = document.createElement('details');
    control.className = `project-step project-step-${direction}`;
    control.hidden = true;
    const arrow = document.createElement('summary');
    arrow.setAttribute('aria-label', label);
    const list = document.createElement('ul');
    control.append(arrow, list);
    const host = direction === 'up' ? upHost : downHost;
    if (host) host.append(control);
    else stage.after(control);
    controls[direction] = { control, arrow, list, refs: [] };
  }

  let pending;
  let promptTimer;
  let navigating = false;
  let preload;
  let preloadTimer;
  let ratio;
  let sample;
  let lastTouchGap;
  let frame = 0;
  const warmed = new Set();
  const budget = { remaining: preloadLimit };

  function dismiss() {
    clearTimeout(promptTimer);
    pending = undefined;
    prompt.hidden = true;
  }

  function checkZoom(direction) {
    const zoom = ratio?.(direction);
    if (!Number.isFinite(zoom) || navigating) return;
    const refs = controls[direction].refs;
    const crossed = direction === 'up' ? zoom >= 1.65 : zoom <= 0.45;
    if (pending && (pending.direction !== direction || !crossed)) dismiss();
    if (!crossed || refs.length !== 1) return;
    const ref = refs[0];
    const now = performance.now();
    clearTimeout(promptTimer);
    promptTimer = setTimeout(dismiss, 3000);
    if (pending && now - pending.last < 3000) {
      const newGesture = now - pending.last >= 180;
      pending.last = now;
      const elapsed = now - pending.start;
      if ((newGesture && elapsed >= 450) || (continuousZoom && elapsed >= 850)) {
        navigating = true;
        window.location.assign(prompt.href);
      }
      return;
    }
    pending = { direction, start: now, last: now };
    prompt.href = appLink(ref);
    const name = ref.name.replace(/^Open\s+/i, '');
    prompt.textContent = `Keep zooming to open ${name}`;
    prompt.hidden = false;
  }

  function scheduleZoom(direction) {
    sample = direction;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      checkZoom(sample);
    });
  }

  stage.addEventListener('wheel', event => {
    if (event.deltaY) scheduleZoom(event.deltaY > 0 ? 'up' : 'down');
  }, { capture: true, passive: true });

  function trackPinch(event) {
    const [first, second] = event.touches;
    const gap = event.touches.length === 2
      ? Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
      : undefined;
    if (gap && lastTouchGap && Math.abs(gap - lastTouchGap) >= 1) {
      scheduleZoom(gap < lastTouchGap ? 'up' : 'down');
    }
    lastTouchGap = gap;
  }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    stage.addEventListener(type, trackPinch, { capture: true, passive: true });
  }

  return {
    setZoomReader(reader) { ratio = reader; },
    update(up, down) {
      dismiss();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      clearTimeout(preloadTimer);
      preload?.abort();
      preload = new AbortController();
      for (const [direction, refs] of Object.entries({ up, down })) {
        const { control, arrow, list } = controls[direction];
        controls[direction].refs = refs;
        control.open = false;
        control.hidden = !refs.length;
        arrow.title = refs.length === 1 ? refs[0].name : arrow.getAttribute('aria-label');
        arrow.onclick = refs.length === 1 ? event => {
          event.preventDefault();
          window.location.assign(appLink(refs[0]));
        } : null;
        list.replaceChildren(...refs.map(ref => {
          const row = document.createElement('li');
          const link = document.createElement('a');
          link.href = appLink(ref);
          link.textContent = ref.name;
          row.append(link);
          return row;
        }));
      }
      const { signal } = preload;
      preloadTimer = setTimeout(async () => {
        for (const refs of [down, up]) {
          if (signal.aborted || budget.remaining <= 0) break;
          const [ref] = refs;
          if (refs.length !== 1 || !ref.url || warmed.has(ref.url.href)) continue;
          try {
            await warmProject(ref, signal, budget);
            warmed.add(ref.url.href);
          } catch {
            // A speculative request can fail without affecting project navigation.
          }
        }
      }, 400);
    },
  };
}
