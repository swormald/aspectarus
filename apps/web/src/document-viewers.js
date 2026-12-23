import lock from '../document-viewer-lock.json';
import { dependency } from '@aspectarus/core';
import { registeredViewerKey, requireAccepts } from '@aspectarus/viewer';

const styles = import.meta.glob('./generated-document-viewers/*/style.css');
const modules = import.meta.glob('./generated-document-viewers/*/viewer.js');
const exportsByRole = { gallery: 'renderPublicationGallery', paper: 'renderPublication' };

export async function documentViewer(ref, base, format, role) {
  const key = registeredViewerKey(lock, ref, role);
  if (!key) throw new Error('This document viewer revision is not registered.');
  const viewer = await dependency(ref, base, 'viewer-document');
  requireAccepts(viewer.entry, format, 'This document viewer does not accept the paper database format.');
  const root = './generated-document-viewers/' + key;
  const [module] = await Promise.all([modules[root + '/viewer.js'](), styles[root + '/style.css']()]);
  return { render: module[exportsByRole[role]], viewer };
}
