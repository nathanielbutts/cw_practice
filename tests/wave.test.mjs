import assert from 'node:assert/strict';
import test from 'node:test';
import { makeWave } from '../js/core/wave.js';

test('WAV preserves the captured float samples and clips any frames after Stop', async () => {
  const a = Float32Array.of(0, 0.25, -0.3);
  const b = Float32Array.of(0, 0, 0.35, 0.75);
  const { blob, frames, audible } = makeWave([a, b], 48000, 6);
  assert.equal(blob.type, 'audio/wav');
  assert.equal(frames, 6);
  assert.equal(audible, true);
  const bytes = await blob.arrayBuffer();
  const view = new DataView(bytes);
  assert.equal(view.getUint32(4, true), bytes.byteLength - 8);
  assert.equal(view.getUint16(20, true), 3);
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(44, true), 6);
  assert.equal(view.getUint32(52, true), 24);
  assert.deepEqual(Array.from({ length: frames }, (_, i) => view.getFloat32(56 + i * 4, true)),
    [...a, ...b.subarray(0, 3)]);
});

test('a silent take has no audible samples and a partial buffer keeps only valid frames', () => {
  const { frames, audible } = makeWave([Float32Array.of(0, 0, 0.25)], 44100, 2);
  assert.equal(frames, 2);
  assert.equal(audible, false);
});
