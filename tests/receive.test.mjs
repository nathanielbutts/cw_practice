import assert from 'node:assert/strict';
import test from 'node:test';
import { fadeGain, interferenceStations } from '../js/core/conditions.js';
import { encodeMorse } from '../js/core/morse.js';
import { ReceiveDecoder, receiveDefaults } from '../js/core/receive.js';
import { buildTimeline } from '../js/core/timing.js';

function decodeSignal(text, { sampleRate = 48000, wpm = 20, frequency = 600, noise = 0, interferer = 0, bandwidth = 120 } = {}) {
  const timeline = buildTimeline(encodeMorse(text), { characterWpm: wpm });
  const signal = new Float32Array(Math.ceil((timeline.duration + 0.55) * sampleRate));
  const lead = Math.round(0.15 * sampleRate);
  for (const { start, duration } of timeline.tones) {
    const begin = lead + Math.round(start * sampleRate);
    const end = begin + Math.round(duration * sampleRate);
    for (let index = begin; index < end; index++) signal[index] = 0.16 * Math.sin(2 * Math.PI * frequency * index / sampleRate);
  }
  let seed = 719;
  for (let index = 0; index < signal.length; index++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    signal[index] += noise * (seed / 2 ** 31 * 2 - 1);
    if (interferer) signal[index] += 0.055 * Math.sin(2 * Math.PI * interferer * index / sampleRate);
  }
  let decoded = '';
  const receiver = new ReceiveDecoder(sampleRate, (character, _, wordBreak) => {
    if (wordBreak && decoded) decoded += ' ';
    decoded += character;
  });
  receiver.configure({ ...receiveDefaults, wpm, bandwidth });
  for (let offset = 0; offset < signal.length; offset += 128) {
    receiver.process(signal.subarray(offset, offset + 128));
  }
  return decoded;
}

test('receiver decodes words and a callsign at typical speeds and sample rates', () => {
  assert.equal(decodeSignal('CQ DE KQ4TIV'), 'CQ DE KQ4TIV');
  assert.equal(decodeSignal('TEST 73', { sampleRate: 44100, wpm: 30 }), 'TEST 73');
  assert.equal(decodeSignal('SOS', { wpm: 12, noise: 0.025, interferer: 910 }), 'SOS');
});

test('receiver rejects filtered-out Morse and broadband noise', () => {
  assert.equal(decodeSignal('CQ CQ', { frequency: 940, bandwidth: 90 }), '');
  assert.equal(decodeSignal('', { noise: 0.13 }), '');
});

test('interference fits the prompt duration and fading keeps a bounded target gain', () => {
  assert.deepEqual(interferenceStations(1, {}), []);
  const stations = interferenceStations(0.27, { qrm: true, pileup: true });
  assert.equal(stations.length, 3);
  for (const { delay, timeline } of stations) {
    assert.ok(delay + timeline.duration <= 0.27 + Number.EPSILON);
    assert.ok(timeline.tones.every(tone => tone.start + tone.duration <= timeline.duration + Number.EPSILON));
  }
  assert.equal(fadeGain(0), 1);
  assert.equal(fadeGain(1.2), 0.24);
});
