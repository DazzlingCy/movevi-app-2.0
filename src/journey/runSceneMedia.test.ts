import assert from 'node:assert/strict';
import test from 'node:test';
import { canSpeculateSceneImages, warmSceneImage, warmScenePoster } from './runSceneMedia';
import { runSceneFilm } from './runSceneArtwork';

test('the picker does not speculate on metered or very slow connections', () => {
  assert.equal(canSpeculateSceneImages({ saveData: true, effectiveType: '4g' }), false);
  assert.equal(canSpeculateSceneImages({ effectiveType: '2g' }), false);
  assert.equal(canSpeculateSceneImages({ effectiveType: 'slow-2g' }), false);
  assert.equal(canSpeculateSceneImages({ effectiveType: '3g' }), false);
  assert.equal(canSpeculateSceneImages({ effectiveType: '4g' }), true);
  assert.equal(canSpeculateSceneImages(), true);
});

test('poster warming uses the exact full-quality URL and shares in-flight image work', async t => {
  const requested: MockImage[] = [];
  let shouldFail = false;
  class MockImage {
    decoding = '';
    fetchPriority = '';
    naturalWidth = 0;
    onload?: () => void;
    onerror?: () => void;
    url = '';
    set src(value: string) {
      this.url = value;
      requested.push(this);
      const fail = shouldFail;
      queueMicrotask(() => {
        if (fail) this.onerror?.();
        else {
          this.naturalWidth = 960;
          this.onload?.();
        }
      });
    }
    async decode() {}
  }
  const original = globalThis.Image;
  globalThis.Image = MockImage as unknown as typeof Image;
  t.after(() => { globalThis.Image = original; });

  const low = warmScenePoster('weekend-at-home');
  const high = warmScenePoster('weekend-at-home', 'high');
  assert.equal(low, high);
  assert.equal(await high, true);
  assert.equal(requested.length, 1);
  assert.equal(requested[0].url, runSceneFilm('weekend-at-home').poster);
  assert.equal(requested[0].fetchPriority, 'high');
  assert.equal(await warmScenePoster('weekend-at-home'), true);
  assert.equal(requested.length, 1);
  assert.ok(requested.every(image => !image.url.endsWith('.mp4')));

  shouldFail = true;
  assert.equal(await warmSceneImage('./unavailable.webp'), false);
  shouldFail = false;
  assert.equal(await warmSceneImage('./unavailable.webp'), true);
  assert.equal(requested.filter(image => image.url === './unavailable.webp').length, 2);
});
