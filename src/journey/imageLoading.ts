export type RailCoverMode = 'full' | 'preview' | 'none';

/** A phone shows one full-width card and part of the next one. */
export function railCoverMode(index: number, selected: number): RailCoverMode {
  if (index < selected - 2 || index > selected + 3) return 'none';
  return index === selected || index === selected + 1 ? 'full' : 'preview';
}

const readyImages = new Set<string>();
const maxReady = 360;

/** Only remember URLs, not decoded bitmaps; the browser owns the actual cache. */
export function markImageReady(url: string) {
  readyImages.delete(url);
  readyImages.add(url);
  if (readyImages.size > maxReady) {
    const oldest = readyImages.values().next().value;
    if (oldest) readyImages.delete(oldest);
  }
}

export function isImageReady(url: string | undefined) {
  return !!url && readyImages.has(url);
}
