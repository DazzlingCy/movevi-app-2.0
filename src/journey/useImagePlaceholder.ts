import { useEffect, useState } from 'react';
import staticPack from '../data/image-previews/static.json';
import routeIndex from '../data/image-previews/index.json';
import { imagePreviewKey } from './imagePreviewKey';

type Pack = Record<string, string>;
const immediate: Pack = staticPack;
const groups: Record<string, string> = routeIndex;
const loaders = import.meta.glob<Pack>('../data/image-previews/routes/*.json', { import: 'default' });
const ready = new Map<string, Pack>();
const pending = new Map<string, Promise<boolean>>();

export function warmImagePreviewPack(cityId: string): Promise<boolean> {
  if (ready.has(cityId)) return Promise.resolve(true);
  const existing = pending.get(cityId);
  if (existing) return existing;
  const load = loaders[`../data/image-previews/routes/${cityId}.json`];
  if (!load) return Promise.resolve(false);
  const task = load().then(pack => {
    ready.set(cityId, pack);
    return true;
  }, () => false).finally(() => pending.delete(cityId));
  pending.set(cityId, task);
  return task;
}

function lookup(key: string | undefined) {
  return key ? immediate[key] ?? ready.get(groups[key])?.[key] : undefined;
}

/** Return a tiny inline photo for the waiting state; never change the real src. */
export function useImagePlaceholder(src: string | undefined, enabled = true) {
  const key = imagePreviewKey(src);
  const [, redraw] = useState(0);
  const cached = lookup(key);
  useEffect(() => {
    if (!enabled || cached || !key || !groups[key]) return;
    let active = true;
    void warmImagePreviewPack(groups[key]).then(success => {
      if (active && success) redraw(value => value + 1);
    });
    return () => { active = false; };
  }, [key, cached, enabled]);
  return enabled && cached ? 'data:image/webp;base64,' + cached : undefined;
}

export function imagePlaceholderStyle(preview?: string) {
  return preview ? {
    backgroundImage: 'url("' + preview + '")',
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  } : undefined;
}
