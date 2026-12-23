import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const image = /\.(?:avif|webp|png|jpe?g|gif|svg|ico)$/i;

/** Hash only published image bytes and their paths, never JS/CSS or route videos. */
export function imageCacheVersion(publicDir: string): string {
  const hash = createHash('sha256');
  function walk(folder: string, prefix = '') {
    const entries = readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const relative = prefix + entry.name;
      const absolute = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (relative === 'images' || relative.startsWith('images/') || relative === 'globe' ||
            relative.startsWith('globe/') || relative === 'video' || relative === 'video/run-scenes') {
          walk(absolute, relative + '/');
        }
      } else if (entry.isFile() && image.test(relative) &&
          (!relative.includes('/') || relative.startsWith('images/') || relative.startsWith('globe/') ||
           (relative.startsWith('video/run-scenes/') && relative.endsWith('.webp')))) {
        // Distinguish path boundaries, moves and content changes.
        hash.update(relative + '\0');
        hash.update(createHash('sha256').update(readFileSync(absolute)).digest());
      }
    }
  }
  walk(publicDir);
  return hash.digest('hex').slice(0, 24);
}
