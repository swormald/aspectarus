// Runs a viewer. Anyone can publish one, so its code runs in a sandboxed frame that can't reach the page,
// its storage or its cookies. The page and the frame only exchange messages.
import { load } from './repo.js';

// The look that pages and viewers share.
export const themeUrl = new URL('theme.css', import.meta.url).href;

const frameHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${themeUrl}">
<style>html, body, #viewer { height: 100%; margin: 0; }</style>
<div id="viewer"></div>
<script type="module">
// Tells the page about scrolling that nothing in the viewer uses, and whether it was over text that scrolls.
let port;
const scrolls = ({ scrollTop, clientHeight, scrollHeight }, distance) => distance < 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1;
addEventListener('wheel', event => {
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
  const over = event.composedPath().filter(node => node instanceof Element);
  const texts = over.filter(node => node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY));
  const used = over.some(node => node.ariaBusy === 'true') || texts.some(node => scrolls(node, distance));
  port?.postMessage({ scroll: { distance: used ? 0 : distance, text: texts.length > 0, time: performance.timeOrigin + event.timeStamp } });
}, { capture: true, passive: true });
addEventListener('message', async ({ data: { code, css, ...options }, ports }) => {
  [port] = ports;
  let viewer;
  const updates = [];
  port.onmessage = ({ data: { insets, ...changes } }) => {
    for (const [side, size] of Object.entries(insets ?? {})) document.body.style.setProperty('--inset-' + side, size + 'px');
    if (insets) return;
    if (viewer) viewer.update(changes);
    else updates.push(changes);
  };
  try {
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const { mount } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    viewer = await mount(document.querySelector('#viewer'), { ...options, onSelect: (record, part) => port.postMessage({ select: { record, part } }), onView: view => port.postMessage({ view }) });
    updates.forEach(changes => viewer.update(changes));
    port.postMessage({ ready: true });
  } catch (error) {
    port.postMessage({ error: String(error?.message ?? error) });
  }
}, { once: true });
</script>`;

// Finds a viewer by the names of its repo and itself, such as globe/light. Its files become full addresses.
export function viewerOf(repos, path) {
  const [repo, viewer] = path.split('/');
  const found = repos[repo]?.manifest.viewers?.[viewer];
  if (!found) throw new Error(`There is no viewer ${path}.`);
  const address = file => file && new URL(file, repos[repo].url).href;
  return { ...found, module: address(found.module), stylesheet: address(found.stylesheet), preview: address(found.preview) };
}

// Fills container with a viewer from viewerOf. data is a list of { format, url, records } from loadDb.
export async function mountViewer(container, { name, module, stylesheet, accepts }, { data, selected, part, view, onSelect, onView, onScroll }) {
  const accepted = list => list.filter(({ format }) => Object.hasOwn(accepts, format));
  if (!accepted(data).length) throw new Error(`${name} can't show ${data.map(({ format }) => format).join(', ')}.`);
  const [code, css] = await Promise.all([
    load(module, 'text'),
    stylesheet ? load(stylesheet, 'text') : '',
  ]);

  const frame = document.createElement('iframe');
  frame.title = name;
  frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
  frame.style.cssText = 'display: block; width: 100%; height: 100%; border: 0;';
  frame.srcdoc = frameHtml;
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  container.append(frame);
  await loaded;

  const { port1: port, port2 } = new MessageChannel();
  await new Promise((resolve, reject) => {
    port.onmessage = ({ data: message }) => {
      if (message.ready) resolve();
      else if (message.error) reject(new Error(`${name}: ${message.error}`));
      else if ('select' in message) onSelect(message.select.record, message.select.part);
      else if ('view' in message) onView(message.view);
      else if ('scroll' in message) onScroll(message.scroll);
    };
    // The frame's origin is opaque, so it can't be named here.
    frame.contentWindow.postMessage({ code, css, url: module, data: accepted(data), selected, part, view }, '*', [port2]);
  }).catch(error => {
    frame.remove();
    throw error;
  });

  return {
    update: changes => port.postMessage(changes.data ? { ...changes, data: accepted(changes.data) } : changes),
    // The space at each side that callouts cover, in pixels.
    setInsets: insets => port.postMessage({ insets }),
    destroy() {
      port.close();
      frame.remove();
    },
  };
}
