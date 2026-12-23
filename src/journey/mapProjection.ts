export const MAP_WIDTH = 400;
export const MAP_HEIGHT = 200;

export function mapWidths(width: number, height: number) {
  const available = height * MAP_WIDTH / MAP_HEIGHT;
  const baseWidth = Math.round(Math.min(available * 1.25, width * 2.25));
  // Keep gesture limits independent of the closer opening and recenter view.
  const referenceWidth = Math.round(baseWidth * 1.5);
  return { min: Math.min(available, width), initial: Math.round(referenceWidth * 1.2), max: referenceWidth * 4 };
}

// Express the pointer in map coordinates before resizing. Include the empty
// margins of a centred map when it is smaller than the viewport.
export function zoomAnchor(cursor: number, scroll: number, size: number, viewport: number) {
  return (cursor + scroll - Math.max(0, (viewport - size) / 2)) / size;
}

// Use the same region grouping for the home map and the journey globe.
export function mapRegionIds(countryCode: string) {
  return countryCode === '156' ? [countryCode, '158'] : [countryCode];
}

// Plate carrée with a fixed 2:1 viewport. Keep a little more ocean above
// the Arctic since the home map omits Antarctica.
export function projectCityMap(longitude: number, latitude: number) {
  return {
    x: (longitude + 180) * MAP_WIDTH / 360,
    y: (100 - latitude) * MAP_HEIGHT / 180,
  };
}

// Unwrap each ring before projecting it. A jump from 179° to -179° crosses
// the edge of the map, not all of its continents. Draw both clipped halves.
export function projectRing(ring: [number, number][]) {
  let previous = ring[0]?.[0] ?? 0;
  let wrap = 0;
  const points = ring.map(([lng, lat]) => {
    const longitude = lng + 360 * Math.round((previous - lng) / 360);
    previous = longitude;
    if (longitude > 180) wrap = -360;
    if (longitude < -180) wrap = 360;
    return { longitude, lat };
  });
  const path = (offset: number) => points.filter(({longitude}, i) => {
    if (!wrap || Math.abs(longitude + offset) <= 180) return true;
    // Keep only the edge intersections, not a second outline of the meridian.
    const previous = points[(i + points.length - 1) % points.length].longitude;
    const next = points[(i + 1) % points.length].longitude;
    return Math.abs(previous + offset) <= 180 || Math.abs(next + offset) <= 180;
  }).map(({ longitude, lat }) => projectCityMap(Math.max(-180, Math.min(180, longitude + offset)), lat));
  return wrap ? [path(0), path(wrap)] : [path(0)];
}

export function cityMapRing(ring: [number, number][]) {
  return projectRing(ring).map(points =>
    points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + 'Z'
  ).join('');
}
