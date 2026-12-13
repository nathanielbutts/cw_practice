import assert from 'node:assert/strict';
import test from 'node:test';

import { decodeMorse, encodeMorse } from '../js/core/morse.js';
import { buildTimeline, getTiming } from '../js/core/timing.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected ${actual} to be near ${expected}`);
}

test('text and Morse round trip across words, callsigns, and punctuation', () => {
  const sample = 'CQ KQ4TIV/4?';
  const encoded = '-.-. --.- / -.- --.- ....- - .. ...- -..-. ....- ..--..';
  assert.equal(encodeMorse(`  ${sample.toLowerCase()}\n`), encoded);
  assert.equal(decodeMorse(encoded), sample);
  assert.equal(decodeMorse('-.-. --.-   -.. .\n\n-.-'), 'CQ DE K');
  assert.equal(encodeMorse(' \n '), '');
  assert.equal(decodeMorse(' \n '), '');
  assert.throws(() => encodeMorse('CQ ✨'), SyntaxError);
  assert.throws(() => decodeMorse('.......'), SyntaxError);
  assert.throws(() => decodeMorse('. / / -'), SyntaxError);
});

test('standard speed places each tone after the correct element, letter, or word gap', () => {
  const timeline = buildTimeline(encodeMorse('AE T'), { characterWpm: 20 });
  assert.equal(timeline.tones.length, 4);
  const expected = [[0, 0.06], [0.12, 0.18], [0.48, 0.06], [0.96, 0.18]];
  timeline.tones.forEach((tone, index) => {
    const [start, duration] = expected[index];
    near(tone.start, start);
    near(tone.duration, duration);
  });
  near(timeline.duration, 1.14);
  assert.deepEqual(buildTimeline(''), { tones: [], duration: 0 });
});

test('Farnsworth speed preserves element timing and the PARIS word rate', () => {
  for (const [characterWpm, effectiveWpm] of [[20, 20], [20, 12], [35, 8]]) {
    const options = { characterWpm, effectiveWpm };
    const timing = getTiming(options);
    const { duration } = buildTimeline(encodeMorse('PARIS'), options);
    near(timing.dit, 1.2 / characterWpm);
    near(timing.dah, 3.6 / characterWpm);
    near(timing.elementGap, timing.dit);
    near(duration + timing.wordGap, 60 / effectiveWpm);
  }
  near(getTiming({ characterWpm: 20, effectiveWpm: 12 }).characterGap, 0.4957894736842105);
});

test('the character spacing multiplier leaves elements and word gaps intact', () => {
  const options = { characterWpm: 20, effectiveWpm: 12 };
  const normal = getTiming(options);
  const wider = getTiming({ ...options, characterSpacing: 2 });
  assert.deepEqual(wider, { ...normal, characterGap: normal.characterGap * 2 });
  assert.throws(() => getTiming({ characterWpm: 20, effectiveWpm: 21 }), RangeError);
  assert.throws(() => getTiming({ characterSpacing: 0 }), RangeError);
});
