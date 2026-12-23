import assert from 'node:assert/strict';
import test from 'node:test';
import { railCoverMode, isImageReady, markImageReady } from './imageLoading';

test('only the selected and partly visible next city request the full cover', () => {
  for (const selected of [0, 20, 69]) {
    const plans = Array.from({ length: 70 }, (_, index) => railCoverMode(index, selected));
    assert.equal(plans[selected], 'full');
    assert.equal(plans.filter(mode => mode === 'full').length, selected === 69 ? 1 : 2);
    assert.ok(plans.filter(mode => mode !== 'none').length <= 6);
    if (selected > 2) assert.equal(plans[selected - 3], 'none');
    if (selected < 66) assert.equal(plans[selected + 4], 'none');
  }
});

test('preview images must have loaded successfully before reuse', () => {
  const preview = './images/cities/grid/abc.webp';
  assert.equal(isImageReady(preview), false);
  markImageReady(preview);
  assert.equal(isImageReady(preview), true);
  assert.equal(isImageReady('./images/cities/cover/abc.webp'), false);
});
