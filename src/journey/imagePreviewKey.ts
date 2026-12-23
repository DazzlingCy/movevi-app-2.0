/** A local asset can have grid/list/feature variants of the identical photo. */
export function imagePreviewKey(src: string | undefined): string | undefined {
  if (!src || /^(?:data:|blob:)/.test(src)) return undefined;
  if (/^https?:\/\//.test(src)) {
    try {
      if (typeof location === 'undefined' || new URL(src).origin !== location.origin) return undefined;
    } catch { return undefined; }
  }
  const path = src.split(/[?#]/, 1)[0];
  const hash = path.match(/(?:^|\/)images\/(?:journey|cities\/(?:cover|fullscreen|grid)|recommendations\/(?:feature|thumbnail|list))\/([a-f0-9]{20})\.(?:webp|jpg|jpeg|png|gif)$/i)?.[1];
  if (hash) return hash.toLowerCase();
  const poster = path.match(/(?:^|\/)video\/run-scenes\/([^/]+)\.webp$/)?.[1];
  if (poster) return 'poster:' + poster;
  const mode = path.match(/(?:^|\/)images\/run-scenes\/mode-covers\/([^/]+)\.webp$/)?.[1];
  if (mode) return 'mode:' + mode;
  const scene = path.match(/(?:^|\/)images\/run-scenes\/(?:cards\/|thumbnails\/)?([^/]+)\.webp$/)?.[1];
  if (scene) return 'scene:' + scene;
  const welfare = path.match(/(?:^|\/)(images\/welfare\/[^/]+\.(?:webp|jpg|jpeg|png))$/i)?.[1];
  return welfare ? 'asset:' + welfare : undefined;
}
