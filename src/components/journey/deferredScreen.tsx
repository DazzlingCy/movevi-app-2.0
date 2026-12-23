import { useEffect, useState, type ComponentType } from 'react';

/** Keep the current transition and navigation mounted while downloading a secondary screen. */
export function deferredScreen<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let ready: ComponentType<Props> | undefined;
  let pending: Promise<void> | undefined;
  function preload() {
    return pending ??= load().then(module => {
      ready = module.default;
    }).catch(() => {
      pending = undefined;
    });
  }

  function DeferredScreen(props: Props) {
    const [Screen, setScreen] = useState(() => ready);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Screen || failed) return;
      let active = true;
      void preload().then(() => {
        if (!active) return;
        if (ready) setScreen(() => ready);
        else setFailed(true);
      });
      return () => { active = false; };
    }, [Screen, failed]);
    if (Screen) return <Screen {...props} />;
    return failed ? (
      <div className="screen-loading" role="alert">
        <span>页面加载失败</span>
        <button type="button" onClick={() => setFailed(false)}>重新加载</button>
      </div>
    ) : (
      <div className="screen-loading" role="status">加载中…</div>
    );
  }
  return Object.assign(DeferredScreen, { preload });
}
