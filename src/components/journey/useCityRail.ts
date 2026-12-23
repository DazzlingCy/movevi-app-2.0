import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { panTo } from './panTo';

// Measure the actual snap positions, including the leading inset and fractional gaps.
function offset(rail: HTMLDivElement, index: number) {
  return (rail.children[index] as HTMLElement).offsetLeft - (rail.children[0] as HTMLElement).offsetLeft;
}

function closest(rail: HTMLDivElement) {
  const last = rail.children.length - 1;
  if (last < 1) return 0;
  // The last city snaps to the right edge, half a step from the penultimate one.
  const end = rail.scrollWidth - rail.clientWidth;
  if (rail.scrollLeft >= (offset(rail, last - 1) + end) / 2) return last;
  const width = offset(rail, last);
  return width ? Math.max(0, Math.round(rail.scrollLeft * last / width)) : 0;
}

export function useCityRail(currentId: string, selectedId: string, onBrowse: (id: string) => void, reduceMotion: boolean,
  overview: { filter: string; scrollTop?: number } | null) {
  const overviewFilter = overview?.filter ?? null;
  const showGrid = overviewFilter !== null;
  const cardRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const ref = showGrid ? gridRef : cardRef;
  const drag = useRef<{ x: number; left: number; index: number } | null>(null);
  const stop = useRef<(() => void) | undefined>(undefined);
  const active = useRef(selectedId);

  const select = useCallback((id: string) => {
    if (active.current === id) return;
    active.current = id;
    onBrowse(id);
  }, [onBrowse]);

  const locate = useCallback((id: string, animate = true) => {
    const rail = ref.current;
    if (!rail) return;
    const key = showGrid ? 'overviewCity' : 'homeCity';
    const index = Array.from(rail.children).findIndex(el => (el as HTMLElement).dataset[key] === id);
    if (index < 0) {
      // A newly selected continent may not contain the highlighted city.
      if (showGrid) rail.scrollTop = 0;
      return;
    }
    stop.current?.();
    const motion = animate && !reduceMotion;
    select(id);
    if (showGrid) {
      const tile = rail.children[index] as HTMLElement;
      const top = tile.offsetTop - (rail.clientHeight - tile.offsetHeight) / 2;
      rail.scrollTo({ top, behavior: motion ? 'smooth' : 'instant' });
      return;
    }
    const left = Math.min(offset(rail, index), rail.scrollWidth - rail.clientWidth);
    delete rail.dataset.dragging;
    rail.dataset.moving = 'true';
    // For long jumps, slide in the target's neighbours instead of flashing
    // through the unloaded covers of every intermediate destination.
    const dx = left - rail.scrollLeft;
    const step = offset(rail, 1);
    if (motion && Math.abs(dx) > step * 2) rail.scrollLeft = left - Math.sign(dx) * step * .65;
    stop.current = panTo(rail, left, motion, () => { delete rail.dataset.moving; });
  }, [ref, showGrid, select, reduceMotion]);

  // Restore the same city before painting the new layout, including returns from routes.
  const previous = useRef(currentId);
  useLayoutEffect(() => {
    active.current = selectedId;
    if (previous.current === currentId && overview?.scrollTop != null && ref.current) {
      ref.current.scrollTop = overview.scrollTop;
    } else {
      locate(previous.current === currentId ? selectedId : currentId, false);
    }
    previous.current = currentId;
    return () => {
      stop.current?.();
      stop.current = undefined;
      drag.current = null;
    };
  }, [currentId, overviewFilter]);

  useEffect(() => {
    const rail = ref.current;
    if (!rail || showGrid) return;
    // Scroll events are frame-aligned. React only updates when the nearest
    // card changes, even during a flick or a drag that reverses direction.
    const follow = () => {
      if (rail.inert || rail.dataset.moving) return;
      const card = rail.children[closest(rail)] as HTMLElement;
      if (card.dataset.homeCity) select(card.dataset.homeCity);
    };
    rail.addEventListener('scroll', follow, { passive: true });
    return () => rail.removeEventListener('scroll', follow);
  }, [ref, select, showGrid]);

  const selectIndex = (rail: HTMLDivElement, index: number) => {
    const card = rail.children[Math.min(rail.children.length - 1, Math.max(0, index))] as HTMLElement;
    if (card.dataset.homeCity) locate(card.dataset.homeCity);
  };

  // Touch and trackpads use native scrolling. Also support dragging with a mouse.
  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    drag.current = null;
    const rail = event.currentTarget;
    if (!start || !rail.dataset.dragging) return;
    const dx = start.x - event.clientX;
    const step = Math.abs(dx) > 36 ? Math.sign(dx) : 0;
    const index = closest(rail);
    selectIndex(rail, index === start.index ? start.index + step : index);
  };
  return {
    locate,
    gridRef,
    railProps: {
      ref: cardRef,
      onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        const rail = event.currentTarget;
        const index = Array.from<Element>(rail.children).findIndex(card => card.hasAttribute('data-selected'));
        const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: rail.children.length - 1 };
        if (!(event.key in keys)) return;
        event.preventDefault();
        rail.focus({ preventScroll: true });
        selectIndex(rail, keys[event.key]);
      },
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        const rail = event.currentTarget;
        drag.current = { x: event.clientX, left: rail.scrollLeft, index: closest(rail) };
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const start = drag.current;
        if (!start || event.pointerType !== 'mouse' || !(event.buttons & 1)) return;
        const dx = start.x - event.clientX;
        const rail = event.currentTarget;
        if (!rail.hasPointerCapture(event.pointerId)) {
          if (Math.abs(dx) < 5) return;
          rail.setPointerCapture(event.pointerId);
          rail.dataset.dragging = 'true';
        }
        rail.scrollLeft = start.left + dx;
      },
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
      onLostPointerCapture: finishDrag,
    },
  };
}
