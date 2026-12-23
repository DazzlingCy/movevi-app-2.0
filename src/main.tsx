import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare const __APP_VERSION__: string;
declare const __IMAGE_CACHE_VERSION__: string;

// Run entirely on demand. No images or videos are downloaded by registration,
// and only image requests are intercepted.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const rememberVisibleImages = () => {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return;
    const urls = Array.from(new Set(Array.from(document.images)
      .filter(image => image.complete && image.naturalWidth > 0)
      .map(image => image.currentSrc || image.src)
      .filter(src => src.startsWith(location.origin + '/')))).slice(0, 24);
    if (urls.length) controller.postMessage({ type: 'remember-visible-images', urls });
  };
  const enableImageCache = () => {
    const url = new URL('image-cache-sw.js', document.baseURI);
    url.searchParams.set('v', __APP_VERSION__);
    url.searchParams.set('media', __IMAGE_CACHE_VERSION__);
    void navigator.serviceWorker.register(url, { updateViaCache: 'none' }).catch(() => {});
  };
  // Start after the first render, rather than waiting on every first-page
  // image. This also caches subsequent navigation during a slow initial load.
  window.setTimeout(enableImageCache, 0);
  navigator.serviceWorker.addEventListener('controllerchange', rememberVisibleImages);
  if (document.readyState === 'complete') rememberVisibleImages();
  else window.addEventListener('load', rememberVisibleImages, { once: true });
}

// Older previews persisted plans. New plans live only in the current page.
try {
  localStorage.removeItem('movevi-workout-plan-v1');
} catch {
  // Storage may be disabled; the app no longer reads or writes saved plans.
}

const checkForNewVersion = async () => {
  try {
    const versionUrl = new URL('version.json', document.baseURI);
    versionUrl.searchParams.set('t', Date.now().toString());

    const response = await fetch(versionUrl, {cache: 'no-store'});
    if (!response.ok) return;

    const payload = (await response.json()) as {version?: string};
    const remoteVersion = payload.version;
    if (!remoteVersion || remoteVersion === __APP_VERSION__) return;

    const pageUrl = new URL(window.location.href);
    if (pageUrl.searchParams.get('v') === remoteVersion) return;

    pageUrl.searchParams.set('v', remoteVersion);
    window.location.replace(pageUrl);
  } catch {
    // 离线或弱网时继续使用当前版本，下次回到前台时再次检查。
  }
};

void checkForNewVersion();

// Mobile Safari and in-app browsers may restore the full React tree from the
// back-forward cache instead of creating a new first-use session. A real reload
// guarantees that the prototype always starts from the journey intro screen.
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void checkForNewVersion();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
