import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { imagePreviewKey } from './imagePreviewKey';

const dir = 'src/data/image-previews';
const staticPack: Record<string, string> = JSON.parse(readFileSync(dir + '/static.json', 'utf8'));
const index: Record<string, string> = JSON.parse(readFileSync(dir + '/index.json', 'utf8'));

test('the same local photo variants share a miniature while posters keep their own composition', () => {
  const hash = '65f540eb13d5aacc3156';
  assert.equal(imagePreviewKey('./images/cities/grid/' + hash + '.webp'), hash);
  assert.equal(imagePreviewKey('/movevi-app-preview/images/cities/cover/' + hash + '.webp?v=1'), hash);
  assert.equal(imagePreviewKey('./images/recommendations/feature/' + hash + '.webp'), hash);
  assert.equal(imagePreviewKey('./images/journey/' + hash + '.jpg'), hash);
  assert.equal(imagePreviewKey('./video/run-scenes/weekend-at-home.webp'), 'poster:weekend-at-home');
  assert.equal(imagePreviewKey('./images/run-scenes/mode-covers/weekend-at-home.webp'), 'mode:weekend-at-home');
  assert.equal(imagePreviewKey('./images/run-scenes/cards/beach-miami.webp'), 'scene:beach-miami');
  assert.equal(imagePreviewKey('https://example.test/images/journey/' + hash + '.jpg'), undefined);
  assert.equal(imagePreviewKey('data:image/jpeg;base64,abc'), undefined);
});

test('every preview pack is valid, lightweight and maps to a real entry', () => {
  const packs = new Map<string, Record<string, string>>();
  const validate = (base64: string) => {
    const bytes = Buffer.from(base64, 'base64');
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.ok(bytes.length < 2500);
  };
  assert.ok(staticPack['65f540eb13d5aacc3156']);
  assert.equal(index['poster:weekend-at-home'], '__scenes');
  assert.ok(JSON.stringify(staticPack).length < 6000, 'Keep startup previews small');
  for (const bytes of Object.values(staticPack)) validate(bytes);
  for (const [key, group] of Object.entries(index)) {
    let pack = packs.get(group);
    if (!pack) {
      const json = readFileSync(dir + '/routes/' + group + '.json', 'utf8');
      assert.ok(json.length < (group.startsWith('__') ? 70000 : 10000), group);
      pack = JSON.parse(json) as Record<string, string>;
      packs.set(group, pack);
    }
    assert.ok(pack[key], key);
    validate(pack[key]);
  }
  assert.ok(Object.keys(staticPack).length + Object.keys(index).length >= 700);
});
