import assert from 'node:assert/strict';
import test from 'node:test';
import { getSceneContentRoute } from './runScenes';
import { chooseRunScenePreview, getNextRunScenePreviewEntries, RUN_SCENE_SIDEBAR_TAGS } from './runSceneTags';

test('each running mode fills consecutive refreshes with six different runnable routes', () => {
  for (const { mode } of RUN_SCENE_SIDEBAR_TAGS) {
    const initial = chooseRunScenePreview(mode);
    assert.ok(initial);
    assert.equal(initial.entries.length, 6);
    const seenImages = new Set<string>();
    let current = initial.entries;

    for (let batch = 0; batch < 4; batch++) {
      current.forEach(({ image }) => seenImages.add(image));
      current = getNextRunScenePreviewEntries(current, seenImages);
      assert.equal(current.length, 6);
      assert.ok(current.every(({ image }) => !seenImages.has(image)));
      assert.equal(new Set(current.map(({ image, coverImage }) => coverImage ?? image)).size, 6);
      const routes = current.map(getSceneContentRoute);
      assert.ok(routes.every(Boolean));
      assert.equal(new Set(routes.map(route => route?.id)).size, 6);
    }
  }
});

test('refresh batches stay disjoint when previously seen routes return to the pool', () => {
  const initial = chooseRunScenePreview(RUN_SCENE_SIDEBAR_TAGS[0].mode);
  assert.ok(initial);
  const seenImages = new Set<string>();
  let current = initial.entries;

  for (let batch = 0; batch < 34; batch++) {
    const previous = new Set(current.map(({ image }) => image));
    previous.forEach(image => seenImages.add(image));
    current = getNextRunScenePreviewEntries(current, seenImages);
    assert.equal(current.length, 6);
    assert.ok(current.every(({ image }) => !previous.has(image)));
  }
});
