// Runs a viewer. Anyone can publish one, so its code runs in a sandboxed frame that can't reach the page,
// its storage or its cookies. The page and the frame only exchange messages.
import { load } from './repo.js';

const frameHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html, body, #viewer { height: 100%; margin: 0; }</style>
<div id="viewer"></div>
<script type="module">
addEventListener('message', async ({ data: { code, css, ...options }, ports: [port] }) => {
  const updates = [];
  port.onmessage = event => updates.push(event.data);
  try {
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const { mount } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const viewer = await mount(document.querySelector('#viewer'), { ...options, onSelect: id => port.postMessage({ select: id }) });
    updates.forEach(changes => viewer.update(changes));
    port.onmessage = event => viewer.update(event.data);
    port.postMessage({ ready: true });
  } catch (error) {
    port.postMessage({ error: String(error?.message ?? error) });
  }
}, { once: true });
</script>`;

// Fills container with the repo's viewer. data is a list of { format, url, records } from loadDb.
export async function mountViewer(container, { manifest, url }, { data, selected, onSelect = () => {} }) {
  if (!manifest.viewer) throw new Error(`${manifest.name} has no viewer.`);
  const { module, stylesheet, accepts } = manifest.viewer;
  const accepted = list => list.filter(({ format }) => Object.hasOwn(accepts, format));
  if (!accepted(data).length) throw new Error(`${manifest.name} can't show ${data.map(({ format }) => format).join(', ')}.`);
  const [code, css] = await Promise.all([
    load(new URL(module, url), 'text'),
    stylesheet ? load(new URL(stylesheet, url), 'text') : '',
  ]);

  const frame = document.createElement('iframe');
  frame.title = manifest.name;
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
      else if (message.error) reject(new Error(`${manifest.name}: ${message.error}`));
      else if ('select' in message) onSelect(message.select);
    };
    // The frame's origin is opaque, so it can't be named here.
    frame.contentWindow.postMessage({ code, css, url: new URL(module, url).href, data: accepted(data), selected }, '*', [port2]);
  }).catch(error => {
    frame.remove();
    throw error;
  });

  return {
    update: changes => port.postMessage(changes.data ? { ...changes, data: accepted(changes.data) } : changes),
    destroy() {
      port.close();
      frame.remove();
    },
  };
}
