import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { runSceneAthleteImage } from './runSceneArtwork';
import { gait, legPose } from './runSceneStride';

for (const uphill of [false, true]) {
  const label = uphill ? 'incline' : 'treadmill';
  test(`${label}: feet stay planted until toe-off and legs keep constant length`, () => {
    const { distance, slope, bone } = gait(uphill);
    for (let n = 0; n <= 1000; n++) {
      const phase = n / 1000;
      const { hipY, kneeX, kneeY, ankleX, ankleY, angle, clearance } = legPose(uphill, phase);
      assert.ok(Math.abs(Math.hypot(kneeX, kneeY - hipY) - bone) < 1e-6);
      assert.ok(Math.abs(Math.hypot(ankleX - kneeX, ankleY - kneeY) - bone) < 1e-6);
      assert.ok(Math.abs(legPose(uphill, phase + .5).hipY - hipY) < 1e-6);
      const toeX = ankleX + 25 * Math.cos(angle) - 17 * Math.sin(angle);
      const toeY = ankleY + 25 * Math.sin(angle) + 17 * Math.cos(angle);
      assert.ok(Math.abs(toeY * Math.cos(slope) - toeX * Math.sin(slope) + clearance) < 1e-6);
      if (phase <= .34) {
        assert.equal(clearance, 0);
        assert.ok(Math.abs(toeX * Math.cos(slope) + toeY * Math.sin(slope) + phase * distance - 47) < 1e-6);
      }
    }
  });

  test(`${label}: positions and velocities match across the stride seam`, () => {
    const dt = .00001;
    const before = legPose(uphill, 1 - dt);
    const start = legPose(uphill, 0);
    const after = legPose(uphill, dt);
    assert.deepEqual(legPose(uphill, 1), start);
    for (const key of ['hipY', 'kneeX', 'kneeY', 'ankleX', 'ankleY', 'angle'] as const) {
      assert.ok(Math.abs((after[key] + before[key] - 2 * start[key]) / dt) < .1, key);
    }
  });
}

for (const mode of ['desk-break', 'weekend-at-home', 'incline-training'] as const) {
  test(`${mode}: the original mobile animation retains its full resolution and cadence`, () => {
    const folder = join('public', 'images', 'run-scenes');
    const timeline = JSON.parse(readFileSync(join(folder, 'atlases', mode, 'timeline.json'), 'utf8'));
    const imagePath = runSceneAthleteImage(mode);
    const animation = readFileSync(join('public', imagePath));
    assert.ok(readFileSync(join('public', runSceneAthleteImage(mode, true))).length < 20_000);

    assert.equal(animation.toString('ascii', 8, 12), 'WEBP');
    assert.equal(animation.toString('ascii', 12, 16), 'VP8X');
    assert.equal(animation[20] & 0x02, 0x02, 'WebP is animated');
    assert.equal(animation.readUIntLE(24, 3) + 1, 318);
    assert.equal(animation.readUIntLE(27, 3) + 1, 354);
    const durations: number[] = [];
    for (let offset = 12; offset + 8 <= animation.length;) {
      const type = animation.toString('ascii', offset, offset + 4);
      const size = animation.readUInt32LE(offset + 4);
      assert.ok(offset + 8 + size <= animation.length);
      if (type === 'ANMF') {
        assert.ok(size >= 16);
        durations.push(animation.readUIntLE(offset + 20, 3));
      }
      offset += 8 + size + (size % 2);
    }
    assert.deepEqual(durations, timeline.durations);
  });
}
