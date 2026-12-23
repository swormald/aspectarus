import lock from '../document-viewer-lock.json';
import { currentUrl, dependency, hasFormat } from './project-loader.js';

const styles = import.meta.glob('./generated-document-viewers/*/style.css');
const modules = import.meta.glob('./generated-document-viewers/*/viewer.js');
const exportsByRole = { gallery: 'renderPublicationGallery', paper: 'renderPublication' };

export async function documentViewer(ref, base, format, role) {
  const key = Object.keys(lock).find(name => {
    if (name !== role && !name.startsWith(role + '-')) return false;
    const registered = lock[name];
    return registered && ref?.id === registered.id && ref.revision === registered.revision
      && typeof ref.manifest === 'string' && currentUrl(ref.manifest) === registered.manifest;
  });
  if (!key) throw new Error('This document viewer revision is not registered.');
  const viewer = await dependency(ref, base, 'viewer-document');
  if (!hasFormat(viewer.entry.accepts, format)) throw new Error('This document viewer does not accept the paper database format.');
  const root = './generated-document-viewers/' + key;
  const [module] = await Promise.all([modules[root + '/viewer.js'](), styles[root + '/style.css']()]);
  return { render: module[exportsByRole[role]], viewer };
}
