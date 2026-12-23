// Run "node scripts/build-home-map.mjs" to refresh the local phone atlas.
// Source: Natural Earth 1:50m via world-atlas (see world-atlas/LICENSE).
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const source = createRequire(import.meta.url)('world-atlas/countries-50m.json');
const [sx, sy] = source.transform.scale;
// Simplify each shared arc once, in degrees, so neighbours keep exactly
// the same border. A 0.10° deviation stays below 1 px on a 3200 px map.
function simplify(arc) {
  let x = 0, y = 0;
  const points = arc.map(([dx, dy]) => [x += dx, y += dy]);
  const result = [points[0]];
  function keep(start, end) {
    const [ax, ay] = points[start];
    const dx = (points[end][0] - ax) * sx, dy = (points[end][1] - ay) * sy;
    const length2 = dx * dx + dy * dy;
    let max = .10 ** 2, split = -1;
    for (let i = start + 1; i < end; i++) {
      const px = (points[i][0] - ax) * sx, py = (points[i][1] - ay) * sy;
      const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
      const dist = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (dist > max) { split = i; max = dist; }
    }
    if (split === -1) result.push(points[end]);
    else { keep(start, split); keep(split, end); }
  }
  keep(0, points.length - 1);
  if (result.length < 4 && x === points[0][0] && y === points[0][1]) return arc;
  return result.map(([x, y], i) => i ? [x - result[i - 1][0], y - result[i - 1][1]] : [x, y]);
}

const arcs = [];
const indices = new Map();
function remap(value) {
  if (Array.isArray(value)) return value.map(remap);
  const id = value < 0 ? ~value : value;
  if (!indices.has(id)) {
    indices.set(id, arcs.length);
    arcs.push(simplify(source.arcs[id]));
  }
  return value < 0 ? ~indices.get(id) : indices.get(id);
}

const geometries = source.objects.countries.geometries
  .filter(country => country.id !== '010')
  .map(({ type, id, arcs }) => ({ type, id, arcs: remap(arcs) }));
const atlas = { type: 'Topology', transform: source.transform,
  objects: { countries: { type: 'GeometryCollection', geometries } }, arcs };
writeFileSync(new URL('../public/globe/home-map.json', import.meta.url), JSON.stringify(atlas));
