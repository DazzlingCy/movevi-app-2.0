// Offline only. Download and extract NE1_50M_SR_W, SR_50M and OB_50M from
// https://www.naturalearthdata.com/downloads/50m-raster-data/ (public domain).
// Run: node scripts/build-world-relief.mjs NE1_50M_SR_W.tif SR_50M.tif OB_50M.tif
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [coverFile, shadeFile, oceanFile] = process.argv.slice(2);
if (!oceanFile) throw new Error('Expected land cover, shaded relief and ocean bottom GeoTIFFs');

// All three grids cover the same longitude/latitude extent at 10800 × 5400.
const width = 2700, height = width / 2;
function grid(file, format) {
  return execFileSync('ffmpeg', [
    '-v', 'error', '-i', file, '-vf', `scale=${width}:${height}:flags=lanczos`,
    '-pix_fmt', format, '-f', 'rawvideo', 'pipe:1',
  ], { maxBuffer: width * height * 4 });
}
const cover = grid(coverFile, 'rgb24');
const shade = grid(shadeFile, 'gray');
const ocean = grid(oceanFile, 'rgb24');
const rgb = Buffer.alloc(width * height * 3);
const clamp = (n, max = 1) => Math.max(0, Math.min(max, n));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t));

for (let i = 0; i < shade.length; i++) {
  const p = i * 3;
  const latitude = 90 - Math.floor(i / width) * 180 / height;
  // Interpret Natural Earth's ocean colour ramp as relative depth. Emphasize
  // continental shelves without drawing a separate glow around the coast.
  const z = ocean[p] * .21 + ocean[p + 1] * .55 + ocean[p + 2] * .24 + 2.7;
  const shelf = mix([10, 29, 54], [21, 51, 85], (z - 149) / 34);
  const sea = mix(shelf, [39, 99, 124], clamp((z - 176) / 7) ** 1.7);

  const r = cover[p], g = cover[p + 1], b = cover[p + 2];
  const forest = mix([38, 90, 88], [129, 160, 131], (r - 155) / 66);
  const soil = mix(forest, [207, 182, 137], (r - g + 8) / 21);
  const surface = mix(soil, [215, 235, 237], (Math.min(r, g, b) - 201) / 42);

  // 206 is the neutral level of the relief grid. Preserve fine ridges when
  // the browser scales the global raster down to the initial phone viewport.
  const light = shade[i] - 206;
  const detail = 4 * shade[i] - (shade[i - 1] ?? shade[i]) - (shade[i + 1] ?? shade[i])
    - (shade[i - width] ?? shade[i]) - (shade[i + width] ?? shade[i]);
  const peaks = mix(surface, [169, 180, 185], clamp((Math.abs(light) - 3) / 16) * .47);
  const terrain = peaks.map(value => clamp(value + light * 3.45 + detail * .14, 255));
  const land = clamp((r - b + 62) / 45) * clamp((latitude + 62) / 5);
  const color = mix(sea, terrain, land);
  for (let c = 0; c < 3; c++) rgb[p + c] = Math.round(color[c]);
}

const output = fileURLToPath(new URL('../public/globe/world-relief.webp', import.meta.url));
execFileSync('ffmpeg', [
  '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`,
  '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'libwebp', '-vf', 'scale=2048:1024',
  '-quality', '60', '-compression_level', '6', '-y', output,
], { input: rgb });
