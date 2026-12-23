// Generate miniature, temporary previews from existing local assets only.
// Full-resolution pictures and videos are never modified.
// Run: npx tsx scripts/build-image-previews.ts
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LOCAL_IMAGE_MANIFEST } from '../src/data/localImageManifest';
import { ROUTE_COVERS } from '../src/data/routeCovers';
import { CITY_PHOTOS } from '../src/data/additionalPhotos';
import { CITIES } from '../src/data/cities';
import { JOURNEY_CITIES } from '../src/journey/data';
import { RUN_SCENES } from '../src/journey/runScenes';

const run = promisify(execFile);
const output = 'src/data/image-previews';
const jobs = new Map<string, { file: string; group: string; edge: number }>();
const index: Record<string, string> = {};
const packs: Record<string, Record<string, string>> = { static: {} };
const stem = (file: string) => basename(file).replace(/\.[^.]+$/, '');
// Only the default visible city row belongs in the startup JS bundle.
// The remainder is downloaded in small packs when the user opens that area.
const initialCityKeys = new Set([
  '65f540eb13d5aacc3156', '13744b29be5ea42d68d3',
  '77e6fbc37a13554b961c', '7b9e0b024d6a1e8756f6',
]);

function add(key: string, file: string, group: string, edge: number) {
  if (jobs.has(key) || !existsSync(join('public', file))) return;
  jobs.set(key, { file, group, edge });
}

// The city art sources already have attribution in the application manifest.
const app = readFileSync('src/components/journey/JourneyApp.tsx', 'utf8');
const block = app.match(/const JOURNEY_CITY_IMAGES[^=]*= ([\s\S]*?);/)?.[1] ?? '';
const cities = new Set([
  ...Array.from(block.matchAll(/https:\/\/[^']+/g), match => match[0]),
  ...Object.values(CITY_PHOTOS).map(photos => photos[0].src),
  ...CITIES.map(city => city.image),
]);
for (const url of cities) {
  const file = LOCAL_IMAGE_MANIFEST[url];
  if (!file) continue;
  const key = stem(file);
  const grid = 'images/cities/grid/' + key + '.webp';
  add(key, existsSync(join('public', grid)) ? grid : file, initialCityKeys.has(key) ? 'static' : '__cities', 48);
}
for (const city of JOURNEY_CITIES) {
  for (const cover of ROUTE_COVERS[city.name] ?? []) {
    const file = LOCAL_IMAGE_MANIFEST[cover.src];
    if (!file) continue;
    const key = stem(file);
    const thumbnail = 'images/recommendations/thumbnail/' + key + '.webp';
    add(key, existsSync(join('public', thumbnail)) ? thumbnail : file, city.id, 40);
  }
}
for (const entry of RUN_SCENES.flatMap(scene => scene.entries)) {
  add('scene:' + entry.image, 'images/run-scenes/cards/' + entry.image + '.webp', '__scenes', 48);
}
// These three covers correspond to different poster composition and are kept separate.
for (const mode of ['desk-break', 'weekend-at-home', 'incline-training']) {
  add('poster:' + mode, 'video/run-scenes/' + mode + '.webp', '__scenes', 64);
  add('mode:' + mode, 'images/run-scenes/mode-covers/' + mode + '.webp', '__scenes', 48);
}
for (const file of readdirSync('public/images/welfare')) {
  if (/\.(?:jpg|jpeg|png|webp)$/i.test(file)) {
    add('asset:images/welfare/' + file, 'images/welfare/' + file, '__welfare', 32);
  }
}

let count = 0;
const queue = [...jobs];
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (;;) {
    const item = queue[next++];
    if (!item) break;
    const [key, { file, group, edge }] = item;
    const { stdout } = await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-threads', '1', '-i', join('public', file),
      '-vf', `scale=${edge}:${edge}:force_original_aspect_ratio=decrease`,
      '-frames:v', '1', '-c:v', 'libwebp', '-quality', '44', '-compression_level', '6',
      '-f', 'webp', 'pipe:1',
    ], { encoding: 'buffer', maxBuffer: 65536, windowsHide: true });
    if (stdout.length < 20 || stdout.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Invalid preview for ' + file);
    (packs[group] ??= {})[key] = stdout.toString('base64');
    if (group !== 'static') index[key] = group;
    if (++count % 100 === 0) console.log(count + '/' + queue.length + ' previews');
  }
}));
const sorted = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
mkdirSync(join(output, 'routes'), { recursive: true });
writeFileSync(join(output, 'static.json'), JSON.stringify(sorted(packs.static)) + '\n');
writeFileSync(join(output, 'index.json'), JSON.stringify(sorted(index)) + '\n');
for (const [group, pack] of Object.entries(packs)) {
  if (group !== 'static') writeFileSync(join(output, 'routes', group + '.json'), JSON.stringify(sorted(pack)) + '\n');
}
console.log(`Generated ${count} tiny previews across ${Object.keys(packs).length} packs; source images unchanged.`);
