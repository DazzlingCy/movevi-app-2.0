import { runSceneFilm, type RunSceneArtwork } from './runSceneArtwork';
import { runSceneImage, type SceneContent } from './runScenes';
import { markImageReady } from './imageLoading';

// Keep the original URLs and bytes: the browser can reuse the very same
// response when the real image mounts rather than downloading a new variant.
type WarmPriority = 'high' | 'auto' | 'low';
type WarmImage = { image: HTMLImageElement; ready: Promise<boolean> };
const images = new Map<string, WarmImage>();
const maxRetainedImages = 12;

export function warmSceneImage(src: string, priority: WarmPriority = 'low'): Promise<boolean> {
  if (typeof Image === 'undefined' || !src) return Promise.resolve(false);
  const existing = images.get(src);
  if (existing) {
    const ranks = { low: 0, auto: 1, high: 2 } as const;
    if (ranks[priority] > (ranks[existing.image.fetchPriority as WarmPriority] ?? 0)) existing.image.fetchPriority = priority;
    images.delete(src);
    images.set(src, existing);
    return existing.ready;
  }

  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = priority;
  image.referrerPolicy = 'no-referrer';
  const ready = new Promise<boolean>(resolve => {
    image.onload = () => {
      markImageReady(src);
      // Decode off the critical rendering path, retaining a bounded set of
      // decoded images for quick returns to the picker and recent routes.
      if (typeof image.decode === 'function') void image.decode().then(() => resolve(true), () => resolve(image.naturalWidth > 0));
      else resolve(image.naturalWidth > 0);
    };
    image.onerror = () => {
      if (images.get(src)?.image === image) images.delete(src);
      resolve(false);
    };
  });
  images.set(src, { image, ready });
  while (images.size > maxRetainedImages) {
    const oldest = images.keys().next().value;
    if (oldest === undefined) break;
    images.delete(oldest);
  }
  image.src = src;
  return ready;
}

export function canSpeculateSceneImages(connection?: { saveData?: boolean; effectiveType?: string }) {
  return !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
}

export function warmScenePoster(mode: RunSceneArtwork, priority: WarmPriority = 'low') {
  return warmSceneImage(runSceneFilm(mode).poster, priority);
}

export function warmSceneRouteImages(entries: readonly SceneContent[], priority: WarmPriority = 'auto') {
  return entries.map(entry => warmSceneImage(runSceneImage(entry, 'card'), priority));
}

// The drawer may warm a few stills, never all three multi-megabyte films.
// Defer this work until the visible menu images have a chance to load.
export function warmScenePickerPosters(modes: readonly RunSceneArtwork[]) {
  if (typeof window === 'undefined') return () => {};
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!canSpeculateSceneImages(connection)) return () => {};
  let cancelled = false;
  const timer = window.setTimeout(async () => {
    for (const mode of modes) {
      if (cancelled || document.hidden) break;
      await warmScenePoster(mode);
    }
  }, 250);
  return () => { cancelled = true; window.clearTimeout(timer); };
}
