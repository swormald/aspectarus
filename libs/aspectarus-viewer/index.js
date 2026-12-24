// @aspectarus/viewer: matching pinned viewer references to the viewers an app has registered.
import { currentUrl, hasFormat, requireValid } from '@aspectarus/core';

// Find the lock entry for a role ("gallery", or a variant like "gallery-previous") that matches a pinned reference.
export function registeredViewerKey(lock, ref, role) {
  return Object.keys(lock).find(name => {
    if (name !== role && !name.startsWith(role + '-')) return false;
    const registered = lock[name];
    return registered && ref?.id === registered.id && ref.revision === registered.revision
      && typeof ref.manifest === 'string' && currentUrl(ref.manifest) === registered.manifest;
  });
}

export function requireAccepts(entry, format, message = 'This viewer does not accept the data format.') {
  if (!hasFormat(entry?.accepts, format)) throw new Error(message);
}

// A shard must provide at least one format the viewer accepts. Older manifests may declare neither.
export function requireMatch(shard, viewer) {
  const { provides } = shard.entry;
  const { accepts } = viewer.entry;
  if (!provides || !accepts) return;
  requireValid(provides.some(format => hasFormat(accepts, format)),
    `${viewer.entry.name || 'The viewer'} accepts ${accepts.join(', ')}, but ${shard.entry.name || 'the data'} provides ${provides.join(', ')}`);
}
