import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, mapWidths, zoomAnchor } from '../../journey/mapProjection';
import { animateMove, panTo } from './panTo';

type Point = { x: number; y: number };
export type MapView = { focus: Point; center: Point; scale: number };
type Gesture = Point & { span: number };
type Navigation = { follow: (point: Point) => void; reset: (point: Point) => void };
const ratio = MAP_HEIGHT / MAP_WIDTH;

function measure([a, b]: Point[]): Gesture {
  if (!b) return { ...a, span: 0 };
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    span: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

export function useMapNavigation(focus: Point, reduceMotion: boolean, savedView: RefObject<MapView | null>) {
  const viewport = useRef<HTMLDivElement>(null);
  const navigation = useRef<Navigation | null>(null);

  useLayoutEffect(() => {
    const el = viewport.current!;
    const atlas = el.firstElementChild as HTMLElement;
    // Only the visible map frame, excluding the translucent tail under the toolbar.
    const frame = el.parentElement!;
    let viewWidth = frame.clientWidth, viewHeight = frame.clientHeight;
    let bounds = mapWidths(viewWidth, viewHeight);
    let width = bounds.initial;
    let selected = focus;
    let stop: (() => void) | undefined;
    const pointers = new Map<number, Point>();
    let rect = el.getBoundingClientRect();
    const position = (event: MouseEvent) => ({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    const clamp = (w: number) => Math.max(bounds.min, Math.min(bounds.max, w));
    const resize = (next: number) => {
      width = clamp(next);
      if (atlas.style.width !== width + 'px') atlas.style.width = width + 'px';
    };
    const center = () => ({ x: viewWidth / 2, y: viewHeight / 2 });
    const anchor = (p: Point) => ({
      x: zoomAnchor(p.x, el.scrollLeft, width, viewWidth),
      y: zoomAnchor(p.y, el.scrollTop, width * ratio, viewHeight),
    });
    const selectedPosition = () => ({ x: selected.x / MAP_WIDTH, y: selected.y / MAP_HEIGHT });
    let wheelFrame = 0;
    const stopWheel = () => {
      cancelAnimationFrame(wheelFrame);
      wheelFrame = 0;
    };
    const locate = (point: Point, animate: boolean) => {
      stopWheel();
      stop?.();
      selected = point;
      const p = selectedPosition();
      stop = panTo(el, p.x * width - viewWidth / 2, animate && !reduceMotion, undefined,
        p.y * width * ratio - viewHeight / 2);
    };

    // A factor of zero restores the original framing of the selected city.
    const zoom = (factor: number, cursor?: Point) => {
      stop?.();
      const from = width;
      const to = factor ? clamp(width * factor) : bounds.initial;
      const start = { x: el.scrollLeft, y: el.scrollTop };
      const end = cursor ?? center();
      const city = selectedPosition();
      const cityVisible = Math.abs(city.x - anchor(center()).x) * width < viewWidth / 2 &&
        Math.abs(city.y - anchor(center()).y) * width * ratio < viewHeight / 2;
      const p = !factor || (!cursor && cityVisible) ? city : anchor(end);
      const left = Math.max(0, Math.min(to - viewWidth, p.x * to - end.x));
      const top = Math.max(0, Math.min(to * ratio - viewHeight, p.y * to * ratio - end.y));
      stop = animateMove(el, reduceMotion ? 0 : 240, t => {
        resize(from + (to - from) * t);
        el.scrollTo(start.x + (left - start.x) * t, start.y + (top - start.y) * t);
      });
    };
    navigation.current = {
      follow(point) {
        // A reset already moves to this city. Don't interrupt its zoom when the card catches up.
        if (point.x !== selected.x || point.y !== selected.y) locate(point, true);
      },
      reset(point) {
        stopWheel();
        selected = point;
        zoom(0);
      },
    };
    // A route page unmounts the map. Save geographic coordinates, not raw pixels,
    // so returning after a rotation or a toolbar resize preserves the same view.
    const snapshot = (): MapView => ({ focus: selected, center: anchor(center()), scale: width / bounds.initial });
    const restore = (view: MapView | null) => {
      resize(bounds.initial * (view?.scale ?? 1));
      if (view && view.focus.x === selected.x && view.focus.y === selected.y) {
        el.scrollTo(view.center.x * width - viewWidth / 2, view.center.y * width * ratio - viewHeight / 2);
      } else {
        locate(selected, false);
      }
    };
    restore(savedView.current);

    const observer = new ResizeObserver(() => {
      if (!frame.clientWidth || !frame.clientHeight || (viewWidth === frame.clientWidth && viewHeight === frame.clientHeight)) return;
      stopWheel();
      stop?.();
      const view = snapshot();
      viewWidth = frame.clientWidth;
      viewHeight = frame.clientHeight;
      bounds = mapWidths(viewWidth, viewHeight);
      restore(view);
    });
    observer.observe(frame);

    let origin: Gesture, pinned: Point, initialWidth: number;
    let moved = false;
    let lastTap: (Point & { time: number }) | undefined;
    let velocity = { x: 0, y: 0 }, lastMove = 0;
    const begin = () => {
      origin = measure([...pointers.values()]);
      pinned = anchor(origin);
      initialWidth = width;
      velocity = { x: 0, y: 0 };
      lastMove = performance.now();
    };
    // Both fingers can dispatch several moves in the same frame. Apply the
    // latest pair together and flush it before changing the gesture anchor.
    let gestureFrame = 0;
    const drawGesture = () => {
      gestureFrame = 0;
      const current = measure([...pointers.values()]);
      if (origin.span > 0) resize(initialWidth * current.span / origin.span);
      el.scrollTo(pinned.x * width - current.x, pinned.y * width * ratio - current.y);
    };
    const flushGesture = () => {
      if (!gestureFrame) return;
      cancelAnimationFrame(gestureFrame);
      drawGesture();
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || pointers.size >= 2) return;
      flushGesture();
      stopWheel();
      stop?.();
      rect = el.getBoundingClientRect();
      pointers.set(e.pointerId, position(e));
      moved = pointers.size > 1;
      (e.target as Element).setPointerCapture(e.pointerId);
      if (moved) {
        for (const id of pointers.keys()) el.setPointerCapture(id);
      }
      begin();
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return;
      const prev = pointers.get(e.pointerId)!;
      const next = position(e);
      pointers.set(e.pointerId, next);
      if (!moved && Math.hypot(next.x - origin.x, next.y - origin.y) < 5) return;
      if (!moved) el.setPointerCapture(e.pointerId);
      moved = true;
      if (!gestureFrame) gestureFrame = requestAnimationFrame(drawGesture);
      const now = performance.now(), dt = Math.max(8, now - lastMove);
      const weight = 1 - Math.exp(-dt / 24);
      velocity.x += ((prev.x - next.x) / dt - velocity.x) * weight;
      velocity.y += ((prev.y - next.y) / dt - velocity.y) * weight;
      lastMove = now;
    };
    const up = (e: PointerEvent) => {
      flushGesture();
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) return begin();
      const now = performance.now();
      if (moved || e.type === 'pointercancel') {
        lastTap = undefined;
        if (e.type === 'pointerup' && now - lastMove < 70 && !reduceMotion && e.pointerType === 'touch') {
          const speed = Math.hypot(velocity.x, velocity.y);
          const coast = Math.min(105, 190 / speed);
          if (speed > .15) stop = panTo(el, el.scrollLeft + velocity.x * coast, true, undefined, el.scrollTop + velocity.y * coast);
        }
        return;
      }
      if ((e.target as Element).closest('button')) {
        lastTap = undefined;
        return;
      }
      const p = position(e);
      if (lastTap && now - lastTap.time < 300 && Math.hypot(lastTap.x - p.x, lastTap.y - p.y) < 24) {
        moved = true;
        lastTap = undefined;
        zoom(width >= bounds.max - 1 ? 0 : 2, p);
      } else lastTap = { ...p, time: now };
    };
    const click = (e: MouseEvent) => {
      // WebKit can retarget a tap in open water to a nearby button. If the
      // pointer actually landed on the map, keep it available for double tap.
      const retargeted = lastTap && (e.target as Element).closest('[data-pin]');
      if (e.detail && (moved || retargeted)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    let wheelTarget = width, wheelCursor: Point, wheelAnchor: Point, lastWheelFrame = 0;
    const drawWheel = (now: number) => {
      const dt = Math.max(1, now - lastWheelFrame);
      lastWheelFrame = now;
      const next = reduceMotion ? wheelTarget : wheelTarget + (width - wheelTarget) * Math.exp(-dt / 44);
      const done = Math.abs(wheelTarget - next) < .5;
      // Keep one geographic anchor so rounded scroll offsets don't accumulate.
      resize(done ? wheelTarget : next);
      el.scrollTo(wheelAnchor.x * width - wheelCursor.x, wheelAnchor.y * width * ratio - wheelCursor.y);
      wheelFrame = done ? 0 : requestAnimationFrame(drawWheel);
    };
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (pointers.size || !width) return;
      if (!wheelFrame) {
        stop?.();
        rect = el.getBoundingClientRect();
        wheelTarget = width;
        lastWheelFrame = performance.now() - 8;
        wheelCursor = position(e);
        wheelAnchor = anchor(wheelCursor);
        wheelFrame = requestAnimationFrame(drawWheel);
      } else if (wheelCursor.x !== e.clientX - rect.left || wheelCursor.y !== e.clientY - rect.top) {
        wheelCursor = position(e);
        wheelAnchor = anchor(wheelCursor);
      }
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      wheelTarget = clamp(wheelTarget * Math.exp(-Math.max(-.4, Math.min(.4, delta * (e.ctrlKey ? .009 : .002)))));
    };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || !['+', '=', '-', '0'].includes(e.key)) return;
      e.preventDefault();
      stopWheel();
      zoom(e.key === '0' ? 0 : e.key === '-' ? 1 / 1.5 : 1.5);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('keydown', key);
    return () => {
      savedView.current = snapshot();
      cancelAnimationFrame(gestureFrame);
      stopWheel();
      stop?.();
      observer.disconnect();
      navigation.current = null;
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('keydown', key);
    };
  }, [reduceMotion, savedView]);

  useLayoutEffect(() => {
    navigation.current?.follow(focus);
  }, [focus.x, focus.y]);

  return { viewport, reset: (point: Point) => navigation.current?.reset(point) };
}
