import { useLayoutEffect, useRef, type RefObject } from 'react';
import { runSceneAthleteImage, type RunSceneArtwork } from '../journey/runSceneArtwork';
import { gait } from '../journey/runSceneStride';
import { createAthleteMotion } from './runSceneMotion';
import styles from './DailyRouteRecommendationsView.module.css';

export type { RunSceneArtwork } from '../journey/runSceneArtwork';
type Context = CanvasRenderingContext2D;
type Point = readonly [number, number];

// The floor and trail anchors refer to the original 840px-wide illustrations.
const scenes = {
  'desk-break':      { crop: .10, ground: 322, lift: .08, size: .96 },
  'weekend-at-home': { crop: .43, ground: 308, lift: .10, size: .91 },
  'incline-training':{ crop: .55, ground: 229, lift: .19, size: .83 },
} as const;

function stroke(ctx: Context, points: readonly Point[], color: string, width: number) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function light(ctx: Context, x: number, y: number, width: number, height: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width, height);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function bar(ctx: Context, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Equipment, shadows and athlete are in one 106 × 118 coordinate system,
// with the centre of the contact surface at (0, 0).
function drawMat(ctx: Context) {
  light(ctx, 0, 3, 53, 6, '#281f1d96');
  ctx.save();
  ctx.transform(1, 0, -.34, .21, 0, 0);
  bar(ctx, -38, -21, 76, 49, 5, '#304b48');
  const mat = ctx.createLinearGradient(-32, 0, 32, 0);
  mat.addColorStop(0, '#9bb9a8');
  mat.addColorStop(.45, '#7c9e90');
  mat.addColorStop(1, '#567e78');
  bar(ctx, -38, -25, 76, 48, 5, mat);
  bar(ctx, -34, -25, 1, 48, .5, '#dbe2c4a1');
  bar(ctx, 33, -25, 1, 48, .5, '#dbe2c47d');
  ctx.restore();
  light(ctx, 2, 0, 27, 4.2, '#20362b99');
  for (const x of [-10, 11]) light(ctx, x, 0, 7.5, 1.8, '#1b271cf5');
}

function drawTreadmill(ctx: Context, seconds: number) {
  light(ctx, 0, 6, 53, 4.8, '#241c19be');
  bar(ctx, -43, 4, 8, 3, 1.4, '#212b2c');
  bar(ctx, 34, 4, 8, 3, 1.4, '#212b2c');
  const rail = ctx.createLinearGradient(0, 0, 0, 6);
  rail.addColorStop(0, '#82918c');
  rail.addColorStop(.24, '#505d5c');
  rail.addColorStop(1, '#263438');
  bar(ctx, -48, -.3, 95, 6, 3, rail);
  bar(ctx, -46, -.9, 83, 1.8, .9, '#182526');
  const { duration, distance } = gait(false);
  const step = (seconds * distance / (3 * duration)) % 14;
  for (let x = -28 - step; x < 36; x += 14) {
    stroke(ctx, [[x - 3, 0], [x, 0]], '#8da39b', .65);
  }
  bar(ctx, -43, 2.1, 61, .7, .35, '#a8c4b777');
  bar(ctx, 21, 2, 9, .9, .45, '#a0f1d6');
  bar(ctx, 32, -2.5, 15, 6.6, 2.6, '#354343');
  stroke(ctx, [[41, .1], [39, -17], [32, -46]], '#233334', 3.7);
  stroke(ctx, [[40, -.4], [38, -17], [31, -45]], '#81908a', 1.2);
  stroke(ctx, [[20, -41], [32, -42], [36, -48]], '#213235', 2.8);
  stroke(ctx, [[28, -45], [41, -51]], '#283638', 4.4);
  stroke(ctx, [[28, -46], [40, -51.5]], '#92bdb5', 1.2);
  stroke(ctx, [[31, -46.8], [34, -48.2]], '#ccffe8', .8);
}

function drawRoom(ctx: Context, time: number, desk: boolean) {
  const breeze = Math.sin(time * .76);
  const x = desk ? 240 : 390;
  const w = desk ? 40 : 108;
  // Moving sunlight across the individual panes, behind the mullions.
  ctx.save();
  ctx.beginPath();
  const columns = desk ? [[203, 35], [246, 31]] : [[282, 46], [337, 49], [391, 51], [452, 47]];
  const rows = desk ? [[22, 62], [89, 62], [157, 63], [226, 51]] : [[84, 60], [151, 95]];
  for (const [left, width] of columns) for (const [top, height] of rows) ctx.rect(left, top, width, height);
  ctx.clip();
  for (let i = 0; i < 12; i++) {
    const dx = Math.sin(i * 24 + time * .25) * w;
    const dy = 150 + Math.sin(i * 19.4 + time * .46) * 93;
    light(ctx, x + dx, dy, 27, 32, i % 3 === 0 ? '#53673047' : '#fffac37a');
  }
  ctx.restore();

  // The beams share a light source and taper across the room.
  ctx.save();
  ctx.translate(x, 60);
  ctx.transform(1, 0, desk ? .65 : -.48, 1, breeze * 6, 0);
  const sun = ctx.createLinearGradient(0, 0, 0, 260);
  sun.addColorStop(0, 'transparent');
  sun.addColorStop(.45, desk ? '#fff7b71e' : '#ffe5a41e');
  sun.addColorStop(1, 'transparent');
  for (const offset of [-.86, -.36, .54]) {
    ctx.fillStyle = sun;
    ctx.fillRect(offset * w, 0, (offset < 0 ? .23 : .5) * w, 260);
  }
  ctx.restore();
  light(ctx, x + 4 * breeze, 156, w * 1.7, 125, '#fff4be43');
  if (desk) {
    light(ctx, 130 + 3 * breeze, 207, 51, 28, '#ffdd815a');
    light(ctx, 390 + 16 * breeze, 215, 145, 103, '#fef3be34');
  } else {
    light(ctx, 347 + 38 * breeze, 311, 151, 26, '#ffde9294');
    light(ctx, 521 + 6 * breeze, 155, 34, 135, '#fff4ce68');
  }

  // Dust catches the light only as it crosses the window.
  for (let i = 0; i < 23; i++) {
    const life = (i * .618 + time * (.054 + .006 * (i % 6))) % 1;
    const px = x + Math.sin(i * 4.9) * (w + 85) + 13 * Math.sin(time * .65 + i);
    const py = 269 - life * 177 + 9 * Math.sin(i + time * .7);
    ctx.globalAlpha = .68 * Math.sin(Math.PI * life);
    ctx.fillStyle = '#fff9d5';
    ctx.beginPath();
    ctx.arc(px, py, .46 + (i % 4) * .23, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHillside(ctx: Context, time: number, stride: number) {
  // Path centreline in the illustration. Near grass travels faster than the far verge.
  const trail = (x: number) => 295 - .068 * x - .00011 * x * x;
  light(ctx, 323 + 18 * Math.sin(time * .32), 107, 136, 99, '#fff2a676');
  light(ctx, 470 + 42 * Math.cos(time * .4), 144, 167, 13, '#fff6df54');
  for (let i = 0; i < 4; i++) {
    const x = 820 - (time * 15 + 362) % 800 + i * 17;
    const y = 100 + Math.sin(time * .8 + i * .6) * 4 + (i % 3) * 6;
    const wing = 1.7 + Math.sin(time * 4.1 + i * 2.2) * 1.5;
    stroke(ctx, [[x - 4, y - wing], [x - 1, y - 1], [x, y], [x + 2, y - 1.5], [x + 4, y - wing]], '#3d4e43bc', 1.2);
  }

  for (let i = 0; i < 46; i++) {
    const x = 840 - (i * 132.49 + time * stride) % 840;
    const y = trail(x) + 6 * Math.sin(i * 4.1);
    stroke(ctx, [[x, y], [x + 1 + i % 4, y - .5]], i % 2 ? '#fff1b85e' : '#79412047', 1.2);
  }
  for (let i = 0; i < 68; i++) {
    const near = i % 2;
    const x = 840 - (i * 49.3 + time * stride * (near ? 1.23 : .76)) % 840;
    const y = trail(x) + (near ? 15 : -12) + (near ? 1 : -1) * (i % 7) * 4;
    const height = 2 + i % 7;
    const bend = 2 + 1.6 * Math.sin(time * 2.1 + x * .024);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + bend * .23, y - height * .6, x + bend, y - height);
    ctx.moveTo(x + 2, y);
    ctx.quadraticCurveTo(x + 3, y - height * .45, x + 5 + bend, y - height * .7);
    ctx.strokeStyle = near ? '#475b3375' : '#fdeb9e94';
    ctx.stroke();
    if (i % 5 === 0) bar(ctx, x + bend - 1.2, y - height - .9, 2.4, 1.8, .9, '#fff0bbce');
  }
}

interface FlatArtworkProps {
  mode: RunSceneArtwork;
  image: string;
  hero: RefObject<HTMLDivElement | null>;
}

export default function RunSceneFlatArtwork({ mode, image, hero }: FlatArtworkProps) {
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const air = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLCanvasElement>(null);
  const poster = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const root = stage.current!;
    const bounds = hero.current;
    if (!bounds) return;
    const bg = photo.current!;
    const atmosphere = air.current!;
    const canvas = figure.current!;
    const frame = canvas.parentElement!;
    const env = atmosphere.getContext('2d');
    const ctx = canvas.getContext('2d');
    const athlete = poster.current!;
    if (!env || !ctx) return;
    const desk = mode === 'desk-break';
    const home = mode === 'weekend-at-home';
    const uphill = mode === 'incline-training';
    const { crop, ground, lift, size } = scenes[mode];
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motion.matches;
    let render: ReturnType<typeof createAthleteMotion> | undefined;
    let ticket = 0;
    let elapsed = 0;
    let lastTime = 0;
    let lastEnvironment = -1;
    let stride = 0;

    const draw = () => {
      if (uphill || elapsed - lastEnvironment >= .05) {
        env.save();
        env.resetTransform();
        env.clearRect(0, 0, atmosphere.width, atmosphere.height);
        env.restore();
        if (uphill) drawHillside(env, elapsed, stride);
        else drawRoom(env, elapsed, desk);
        lastEnvironment = elapsed;
      }
      ctx.save();
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      if (desk) drawMat(ctx);
      if (home) drawTreadmill(ctx, elapsed);
      if (!reduced) render?.(ctx, elapsed);
    };

    const resize = () => {
      const width = root.clientWidth;
      const rect = bounds.getBoundingClientRect();
      if (!width || !rect.height) return;
      const bottom = rect.bottom - root.getBoundingClientRect().top;
      const h = bottom + 60;
      const w = Math.min(width * (home ? .465 : .5), 212, rect.height * size);
      const cx = width * .737;
      const floor = bottom - w * lift;
      const dpr = Math.min(2, window.devicePixelRatio);
      root.style.height = `${h}px`;
      frame.style.width = `${w}px`;
      frame.style.left = `${cx - w / 2}px`;
      frame.style.top = `${floor - w * 109 / 106}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(w * dpr * 118 / 106);
      ctx.setTransform(canvas.width / 106, 0, 0, canvas.height / 118, canvas.width / 2, canvas.height * 109 / 118);
      ctx.lineCap = ctx.lineJoin = 'round';
      // Cover the whole header and pin the painted ground directly beneath the feet.
      const ratio = ground / (bg.naturalHeight || 357);
      const imageHeight = floor / ratio;
      const scale = Math.max(width / (bg.naturalWidth || 840), imageHeight / (bg.naturalHeight || 357));
      const space = width - (bg.naturalWidth || 840) * scale;
      // (520, 229) is the centre of the painted trail at the runner's feet.
      const left = uphill ? Math.min(0, Math.max(space, cx - 520 * scale)) : space * crop;
      const top = floor - scale * ground;
      bg.style.height = `${imageHeight}px`;
      bg.style.objectPosition = `${left}px ${ratio * 100}%`;
      atmosphere.width = Math.round(width * dpr);
      atmosphere.height = Math.round(h * dpr);
      env.setTransform(scale * dpr, 0, 0, scale * dpr, left * dpr, top * dpr);
      env.lineCap = env.lineJoin = 'round';
      const { duration, distance } = gait(uphill);
      stride = distance * w / (duration * 318 * scale);
      lastEnvironment = -1;
      draw();
    };
    const tick = (now: number) => {
      // Sample the actual display time, including on high-refresh screens.
      // Cap isolated long tasks so a delayed frame cannot skip a whole step.
      if (lastTime) elapsed += Math.min(40, now - lastTime) / 1000;
      lastTime = now;
      draw();
      ticket = requestAnimationFrame(tick);
    };
    const syncMotion = () => {
      cancelAnimationFrame(ticket);
      lastTime = 0;
      if (document.hidden) return;
      reduced = motion.matches;
      if (reduced) elapsed = 0;
      if (!reduced && !render && athlete.naturalWidth) {
        render = createAthleteMotion(athlete, mode);
      }
      lastEnvironment = -1;
      draw();
      athlete.style.visibility = render && !reduced ? 'hidden' : 'visible';
      if (render && !reduced) ticket = requestAnimationFrame(tick);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(bounds);
    bg.addEventListener('load', resize);
    athlete.addEventListener('load', syncMotion);
    motion.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncMotion);
    resize();
    syncMotion();
    return () => {
      athlete.removeEventListener('load', syncMotion);
      cancelAnimationFrame(ticket);
      observer.disconnect();
      bg.removeEventListener('load', resize);
      document.removeEventListener('visibilitychange', syncMotion);
      motion.removeEventListener('change', syncMotion);
    };
  }, [hero, mode]);

  return (
    <div className={styles.sceneBackdrop} ref={stage} aria-hidden="true">
      <div className={styles.sceneFlatArtwork}>
        <img ref={photo} className={styles.sceneFlatBackground} src={image} alt="" decoding="async" fetchPriority="high" draggable={false} />
        <canvas ref={air} />
      </div>
      <div className={styles.sceneAthleteFrame} data-mode={mode}>
        <canvas ref={figure} />
        <img ref={poster} src={runSceneAthleteImage(mode, true)} alt="" fetchPriority="high" draggable={false} />
      </div>
    </div>
  );
}

