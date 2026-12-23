import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent, type Ref, type RefObject } from 'react';
import { feature, mesh } from 'topojson-client';
import { RefreshCw } from 'lucide-react';
import { JOURNEY_CITIES, getJourneyCity } from '../../journey/data';
import { type getHomeCityAccess, nearestPublishedCity, publishedRegions } from '../../journey/homeCities';
import { cityMapRing, MAP_HEIGHT, MAP_WIDTH, mapRegionIds, projectCityMap } from '../../journey/mapProjection';
import type { JourneyCity, JourneyState } from '../../journey/types';
import styles from './WorldMap.module.css';
import { useMapNavigation, type MapView } from './useMapNavigation';

type Ring = [number, number][];
type Geometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
type Country = { id: string; geometry: Geometry | null };
type Land = { base: string; lit: { id: string; d: string }[]; borders: string; mutedBorders: string };

function outline(geometry: Geometry) {
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  return rings.map(cityMapRing).join('');
}

// Cache the local topology and projected paths across visits, including React strict mode.
let outlines: Promise<Land> | undefined;
function loadOutlines() {
  return outlines ??= fetch(`${import.meta.env.BASE_URL}globe/home-map.json`)
    .then(response => {
      if (!response.ok) throw new Error('Map topology unavailable');
      return response.json();
    })
    .then(topology => {
      const { features } = feature(topology, topology.objects.countries) as unknown as { features: Country[] };
      // Shared arcs are open lines. Closing them like polygon rings would draw
      // diagonals across the map. Draw each border once, above the terrain.
      const borders = (published: boolean) => mesh(topology, topology.objects.countries, (a, b) =>
        a !== b && (publishedRegions.has(String(a.id)) || publishedRegions.has(String(b.id))) === published
      ).coordinates.map(line => line.map(([lng, lat], i) => {
        const { x, y } = projectCityMap(lng, lat);
        return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
      }).join('')).join('');
      const land: Land = { base: '', lit: [], borders: borders(true), mutedBorders: borders(false) };
      for (const { id, geometry } of features) {
        if (!geometry || id === '010') continue;
        const d = outline(geometry);
        if (publishedRegions.has(id)) {
          // Some countries have a separate entry for outlying islands.
          const region = land.lit.find(item => item.id === id);
          if (region) region.d += d;
          else land.lit.push({ id, d });
        } else land.base += d;
      }
      return land;
    })
    .catch(error => { outlines = undefined; throw error; });
}

const point = (city: JourneyCity) => projectCityMap(city.longitude, city.latitude);
const featured = new Set(['new-york', 'rio', 'paris', 'moscow', 'beijing', 'tokyo', 'sydney',
  'singapore', 'dubai', 'cairo', 'cape-town', 'mexico-city']);
const locations = JOURNEY_CITIES.map(city => ({ city, ...point(city) }));
const cities = locations.map(item => {
  // Scale the tap targets with the spacing between cities.
  const nearest = Math.min(...locations.filter(p => p !== item).map(p => Math.hypot(p.x - item.x, p.y - item.y)));
  return { ...item, nearest, style: {
    left: `${item.x / MAP_WIDTH * 100}%`, top: `${item.y / MAP_HEIGHT * 100}%`,
    '--hit': `${nearest / MAP_WIDTH * 100}cqw`,
  } };
});

// In dense areas a tap can reach two buttons. Prefer the nearest point
// regardless of DOM order, but let labels and keyboard selection stay exact.
function resolvePin(event: MouseEvent<HTMLButtonElement>, cityId: string) {
  if (!event.detail || event.target !== event.currentTarget) return cityId;
  const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * MAP_WIDTH / bounds.width;
  const y = (event.clientY - bounds.top) * MAP_HEIGHT / bounds.height;
  const distance = (p: typeof cities[number]) => (p.x - x) ** 2 + (p.y - y) ** 2;
  return cities.reduce((a, b) => distance(a) < distance(b) ? a : b).city.id;
}

// Labels move together while panning. Recompute only on resize, zoom or selection.
function placeLabels(atlas: Element, labels: HTMLSpanElement[]) {
  const width = atlas.clientWidth, height = atlas.clientHeight;
  if (!width || !height) return;
  const pins = cities.map(({ city, nearest, x, y }, i) => {
    const label = labels[i];
    const button = label.parentElement!;
    const selected = button.getAttribute('aria-pressed') === 'true';
    const priority = selected ? 0 : button.hasAttribute('data-completed') ? 1 : featured.has(city.id) ? 2 : 3;
    return { label, selected, priority, nearest, x: x / MAP_WIDTH * width, y: y / MAP_HEIGHT * height,
      w: label.offsetWidth, h: label.offsetHeight };
  }).sort((a, b) => a.priority - b.priority || b.nearest - a.nearest);
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  for (const { label, selected, priority, x, y, w, h } of pins) {
    let visible = false;
    if (priority < 3 || width > 710) {
      const gap = selected ? h + 1 : 16;
      const margin = priority === 3 ? 12 : 5;
      // Put the active name above its pin, clear of the raised overview controls.
      const below = !selected && y > height * .39 && y + gap + h / 2 < height * .9;
      const directions = below ? [1, -1] : [-1, 1];
      for (const shift of [0, -w / 3, w / 3]) {
        const left = Math.max(12, Math.min(width - w - 12, x - w / 2 + shift));
        const right = left + w;
        const direction = directions.find(d => {
          const top = y + d * gap - h / 2, bottom = top + h;
          if (top < 6 || bottom > height - 6) return false;
          if (placed.some(box => box.left < right + margin && box.right > left - margin
            && box.top < bottom + margin && box.bottom > top - margin)) return false;
          return selected || !pins.some(p => p.x > left - 3 && p.x < right + 3 && p.y > top - 3 && p.y < bottom + 3);
        });
        if (!direction) continue;
        const top = y + direction * gap - h / 2;
        placed.push({ left, right, top, bottom: top + h });
        label.style.setProperty('--shift', `${left + w / 2 - x}px`);
        label.toggleAttribute('data-below', direction > 0);
        visible = true;
        break;
      }
    }
    label.toggleAttribute('data-overlap', !visible);
  }
}

const Geography = memo(function Geography({ land, unlockedRegions }: { land?: Land | null; unlockedRegions: Set<string> }) {
  return (
    <>
      <defs>
        <linearGradient id="home-land" x2="0" y2="1">
          <stop stopColor="#5486a0" />
          <stop offset="1" stopColor="#3c6480" />
        </linearGradient>
        <linearGradient id="home-lit" x2=".2" y2="1">
          <stop stopColor="#36e2be" />
          <stop offset="1" stopColor="#0e9c99" />
        </linearGradient>
        <linearGradient id="home-locked" x2=".2" y2="1">
          <stop stopColor="#8acfee" />
          <stop offset="1" stopColor="#549ac4" />
        </linearGradient>
        <linearGradient id="home-grid" x2="0" y2="1">
          <stop stopColor="#9dcfff" stopOpacity="0" />
          <stop offset=".2" stopColor="#9dcfff" stopOpacity=".09" />
          <stop offset=".72" stopColor="#9dcfff" stopOpacity=".09" />
          <stop offset="1" stopColor="#9dcfff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#9dcfff" strokeWidth=".7">
        {[-30, 0, 30, 60].map(lat => <path key={lat} opacity=".075" d={`M0 ${projectCityMap(0, lat).y}h${MAP_WIDTH}`} />)}
        <path stroke="url(#home-grid)" d={Array.from({ length: 12 }, (_, i) => `M${MAP_WIDTH * i / 12} 0v${MAP_HEIGHT}`).join('')} />
      </g>
      {land && <>
        <path d={land.base} fill="url(#home-land)" fillRule="evenodd"
          stroke="#86c2de" strokeWidth=".55" strokeOpacity=".6" strokeLinejoin="round" />
        <defs>
          {land.lit.map(({ id, d }) =>
            <path key={id} id={`region-${id}`} d={d} fillRule="evenodd" vectorEffect="non-scaling-stroke" />)}
        </defs>
        <g fill="url(#home-lit)" stroke="#9affdf" strokeWidth=".48" strokeOpacity=".76" strokeLinejoin="round">
          {land.lit.map(({ id }) => {
            const locked = !unlockedRegions.has(id);
            return <use key={id} href={`#region-${id}`} data-region={id} data-locked={locked || undefined}
              fill={locked ? 'url(#home-locked)' : undefined} stroke={locked ? '#b1e2ef' : undefined} />;
          })}
        </g>
      </>}
    </>
  );
});

export interface WorldMapHandle {
  recenter: () => void;
}

interface WorldMapProps {
  ref: Ref<WorldMapHandle>;
  savedView: RefObject<MapView | null>;
  gridHeading?: RefObject<HTMLElement | null>;
  state: JourneyState;
  access: ReturnType<typeof getHomeCityAccess>;
  selectedId: string;
  onLocate: (cityId: string) => void;
  reduceMotion: boolean;
}

// Scrolling newly visible covers into the grid shouldn't redraw the map and its pins.
export default memo(function WorldMap({ ref, savedView, gridHeading, state, access, selectedId, onLocate, reduceMotion }: WorldMapProps) {
  const { lockedCities, unlockedRegions } = access;
  const completed = new Set(state.completedCityIds);
  const selectedCity = getJourneyCity(selectedId)!;
  const focus = point(selectedCity);
  const [land, setLand] = useState<Land | null>();
  const { viewport, reset } = useMapNavigation(focus, reduceMotion, savedView);

  useLayoutEffect(() => {
    const root: HTMLDivElement | null = viewport.current;
    const atlas = root?.firstElementChild;
    const selected = root?.querySelector('[data-pin][aria-pressed="true"] span');
    if (!root || !atlas || !selected) return;
    const labels = Array.from(root.querySelectorAll<HTMLSpanElement>('[data-pin] span'));
    // The labels move with their pins. Re-evaluate collisions at intermediate
    // zoom levels and once at rest, instead of measuring all 70 on every pixel.
    let lastWidth = 0, settle: number;
    const layout = () => {
      lastWidth = atlas.clientWidth;
      placeLabels(atlas, labels);
    };
    const spacing = new ResizeObserver(entries => {
      clearTimeout(settle);
      if (entries.some(entry => entry.target === selected)
        || Math.abs(atlas.clientWidth - lastWidth) > lastWidth * .08) layout();
      else settle = window.setTimeout(layout, 75);
    });
    spacing.observe(atlas);
    spacing.observe(selected);
    return () => {
      clearTimeout(settle);
      spacing.disconnect();
    };
  }, [viewport, selectedId, state.completedCityIds]);

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    // Keep the translucent area free of labels and pins. offsetTop is the
    // heading's final position even while the sheet is sliding into place.
    let edges: IntersectionObserver | undefined;
    const resize = new ResizeObserver(() => {
      edges?.disconnect();
      const overlap = parseFloat(getComputedStyle(root).paddingBottom);
      const bottom = overlap + Math.max(0, -(gridHeading?.current?.offsetTop ?? 0));
      edges = new IntersectionObserver(entries => {
        for (const entry of entries) {
          entry.target.toggleAttribute('data-clipped', entry.intersectionRatio < .98);
        }
      }, { root, rootMargin: `0px -2px -${bottom}px`, threshold: .98 });
      root.querySelectorAll('[data-pin] span, [data-city]').forEach(node => edges!.observe(node));
    });
    resize.observe(root);
    return () => { resize.disconnect(); edges?.disconnect(); };
  }, [viewport, gridHeading]);

  useImperativeHandle(ref, () => ({
    recenter() {
      reset(point(getJourneyCity(state.currentCityId)!));
      onLocate(state.currentCityId);
    },
  }));

  useEffect(() => {
    if (land) return;
    if (land === null) {
      const retry = () => setLand(undefined);
      window.addEventListener('online', retry);
      return () => window.removeEventListener('online', retry);
    }
    let active = true;
    loadOutlines().then(paths => { if (active) setLand(paths); }, () => { if (active) setLand(null); });
    return () => { active = false; };
  }, [land]);

  return (
    <section className={styles.map} aria-label="世界地图">
      <div className={styles.viewport} ref={viewport} tabIndex={0} role="group" aria-label="左右滑动查看地图"
        aria-description="双指或滚轮缩放，拖动平移，双击放大">
        <div className={styles.atlas} style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}>
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true" onClick={event => {
            const region = (event.target as SVGElement).dataset.region;
            if (!region) return;
            const box = event.currentTarget.getBoundingClientRect();
            const city = nearestPublishedCity(region,
              (event.clientX - box.left) * MAP_WIDTH / box.width,
              (event.clientY - box.top) * MAP_HEIGHT / box.height);
            if (city) onLocate(city.id);
          }}>
            <Geography land={land} unlockedRegions={unlockedRegions} />
          </svg>
          {/* Natural Earth rasters start at 90° N. Align them with the SVG's padded projection. */}
          <div aria-hidden="true" className={styles.terrain} style={{ top: `${projectCityMap(0, 90).y / MAP_HEIGHT * 100}%` }} />
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true">
            {land && <g fill="none" strokeLinejoin="round" strokeLinecap="round">
              <path d={land.mutedBorders} stroke="#132f49" strokeOpacity=".66" strokeWidth=".7" />
              <path d={land.borders} stroke="#0a2a44" strokeOpacity=".86" strokeWidth=".88" />
              {mapRegionIds(selectedCity.countryCode).map(id => publishedRegions.has(id) &&
                <use key={id} href={`#region-${id}`} className={styles.highlight} />)}
            </g>}
          </svg>
          {cities.map(({ city, style }) => (
            <i key={city.id} aria-hidden="true" className={styles.point} data-city={city.id} data-minor={!featured.has(city.id) || undefined}
              data-locked={lockedCities.has(city.id) || undefined} data-completed={completed.has(city.id) || undefined}
              data-selected={city.id === selectedId || undefined}
              style={style} />
          ))}
          {cities.map(({ city, style }) => {
            const selected = selectedId === city.id;
            const locked = lockedCities.has(city.id);
            return (
              <button type="button" key={city.id} className={styles.marker} style={style}
                data-locked={locked || undefined} data-completed={completed.has(city.id) || undefined}
                data-pin={city.id} aria-pressed={selected} aria-controls="home-city-list"
                aria-label={`定位${city.name}卡片`} aria-description={completed.has(city.id) ? '已完成' : locked ? '未解锁' : city.id === state.currentCityId ? '当前目的地' : '即将开放'}
                onClick={event => onLocate(resolvePin(event, city.id))}>
                <span>{city.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      {land === null && (
        <button type="button" className={styles.error} onClick={() => setLand(undefined)}>
          地图加载失败<span><RefreshCw size={14} aria-hidden="true" />重试</span>
        </button>
      )}
    </section>
  );
});
