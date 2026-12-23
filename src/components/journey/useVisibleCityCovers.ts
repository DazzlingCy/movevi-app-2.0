import { useEffect, useRef, useState, type RefObject } from 'react';

/** Load grid tiles only in the scroll viewport plus a small approach margin.
 *  Retain visited tiles so filters and returning from details never flash.
 */
export function useVisibleCityCovers(root: RefObject<HTMLDivElement | null>, active: boolean, ids: string) {
  const seenRef = useRef(new Set<string>());
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => seenRef.current);
  useEffect(() => {
    const grid: HTMLDivElement | null = root.current;
    if (!active || !grid) return;
    const nodes = Array.from<HTMLElement>(grid.querySelectorAll<HTMLElement>('[data-overview-city]'));
    const add = (idsToAdd: string[]) => {
      const next = new Set(seenRef.current);
      for (const id of idsToAdd) next.add(id);
      if (next.size !== seenRef.current.size) {
        seenRef.current = next;
        setSeen(next);
      }
    };
    if (typeof IntersectionObserver === 'undefined') {
      // Native lazy loading remains the fallback for older webviews.
      add(nodes.map(node => node.dataset.overviewCity!).filter(Boolean));
      return;
    }
    const observer = new IntersectionObserver(entries => {
      const arriving = entries.filter(entry => entry.isIntersecting);
      for (const entry of arriving) observer.unobserve(entry.target);
      add(arriving.map(entry => (entry.target as HTMLElement).dataset.overviewCity!).filter(Boolean));
    }, { root: grid, rootMargin: '96px 0px', threshold: 0 });
    for (const node of nodes) {
      if (!seenRef.current.has(node.dataset.overviewCity!)) observer.observe(node);
    }
    return () => observer.disconnect();
  }, [root, active, ids]);
  return seen;
}
