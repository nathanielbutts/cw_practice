import assert from 'node:assert/strict';
import test from 'node:test';

import { LiveDecoder } from '../js/core/decoder.js';
import { PaddleKeyer, calibrateWpm, classifyClosure } from '../js/core/keyer.js';

function manualClock() {
  const timers = new Map();
  let instant = 0;
  return {
    now: () => instant,
    set(callback, delay) {
      const timer = Symbol();
      timers.set(timer, { callback, at: instant + delay });
      return timer;
    },
    clear: timer => timers.delete(timer),
    advanceTo(at) {
      while (timers.size) {
        const [timer, task] = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (task.at > at) break;
        instant = task.at;
        timers.delete(timer);
        task.callback();
      }
      instant = at;
    },
  };
}

function paddleTest(mode) {
  const clock = manualClock();
  const elements = [];
  const paddles = new PaddleKeyer({
    clock,
    onElement: (element, start, duration) => elements.push([element, start, duration]),
  });
  paddles.configure(mode, 60);
  return { clock, elements, paddles };
}

test('single paddle repeats a held element and remembers a tap during a mark', () => {
  const { clock, elements, paddles } = paddleTest('single');
  paddles.press('-');
  clock.advanceTo(240);
  paddles.release('-');
  paddles.press('.');
  paddles.release('.');
  clock.advanceTo(1000);
  assert.deepEqual(elements, [['-', 0, 180], ['-', 240, 180], ['.', 480, 60]]);
});

test('iambic A and B alternate during a squeeze and B adds one opposite element on release', () => {
  for (const mode of ['iambic-a', 'iambic-b']) {
    const { clock, elements, paddles } = paddleTest(mode);
    paddles.press('.');
    paddles.press('-');
    clock.advanceTo(150);
    paddles.release('.');
    paddles.release('-');
    clock.advanceTo(1000);
    const expected = [['.', 0, 60], ['-', 120, 180]];
    if (mode === 'iambic-b') expected.push(['.', 360, 60]);
    assert.deepEqual(elements, expected);
  }
});

test('iambic A remembers a tap made with the other paddle released and reset cancels repeats', () => {
  const { clock, elements, paddles } = paddleTest('iambic-a');
  paddles.press('-');
  paddles.release('-');
  clock.advanceTo(25);
  paddles.press('.');
  paddles.release('.');
  clock.advanceTo(240);
  paddles.reset();
  clock.advanceTo(1000);
  assert.deepEqual(elements, [['-', 0, 180], ['.', 240, 60]]);
});

test('straight-key calibration uses the median and separates dits from dahs', () => {
  assert.equal(calibrateWpm([180, 58, 59, 60, 62]), 20);
  assert.equal(classifyClosure(10, 60), '');
  assert.equal(classifyClosure(65, 60), '.');
  assert.equal(classifyClosure(170, 60), '-');
  assert.throws(() => calibrateWpm([]), RangeError);
});

test('live decoding retains word breaks through multi-element letters and drops pending marks on reset', () => {
  const clock = manualClock();
  const letters = [];
  const decoder = new LiveDecoder({ clock, onCharacter: (...character) => letters.push(character) });
  decoder.configure(60);

  const send = (element, start, end) => {
    clock.advanceTo(start);
    decoder.begin(start);
    clock.advanceTo(end);
    decoder.finish(element, end);
  };

  send('.', 0, 60);
  send('.', 490, 550);
  send('-', 610, 790);
  clock.advanceTo(925);
  assert.deepEqual(letters, [['E', '.', false], ['A', '.-', true]]);
  send('-', 1000, 1180);
  decoder.reset();
  clock.advanceTo(1800);
  assert.equal(letters.length, 2);
});
