// Run only during a transition. Touch or wheel input takes control immediately.
export function animateMove(el: HTMLElement, duration: number, update: (progress: number) => void, onEnd?: () => void) {
  if (!duration) {
    update(1);
    onEnd?.();
    return;
  }
  let frame: number | undefined;
  const finish = () => {
    if (frame === undefined) return;
    cancelAnimationFrame(frame);
    frame = undefined;
    el.removeEventListener('pointerdown', finish);
    el.removeEventListener('wheel', finish);
    onEnd?.();
  };
  const began = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - began) / duration));
    update(1 - (1 - t) ** 3 * (1 + 2 * t));
    if (t < 1) frame = requestAnimationFrame(tick);
    else finish();
  };
  el.addEventListener('pointerdown', finish);
  el.addEventListener('wheel', finish, { passive: true });
  frame = requestAnimationFrame(tick);
  return finish;
}

// Share a bounded easing curve between the map and the card strip.
export function panTo(el: HTMLElement, target: number, animate: boolean, onEnd?: () => void, top = 0) {
  const x = el.scrollLeft, y = el.scrollTop;
  const dx = Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth)) - x;
  const dy = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight)) - y;
  const distance = Math.hypot(dx, dy);
  const duration = animate && distance > 1 ? Math.min(355, 220 + distance * .4) : 0;
  return animateMove(el, duration, t => el.scrollTo(x + dx * t, y + dy * t), onEnd);
}
