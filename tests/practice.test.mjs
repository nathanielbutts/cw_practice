import assert from 'node:assert/strict';
import test from 'node:test';

import { decodeMorse, encodeMorse } from '../js/core/morse.js';
import {
  kochOrder, kochRoundFormat, lessonCharacters, qsoExchange, receivePrompt, scoreCopy, sendingPrompt,
} from '../js/core/practice.js';

const random = () => 0.9;

test('Koch begins with KM and adds each supported lesson character once', () => {
  assert.equal(lessonCharacters(1), 'KM');
  assert.equal(lessonCharacters(2), 'KMR');
  assert.equal(lessonCharacters(39), kochOrder);
  assert.equal(kochOrder.length, 40);
  assert.equal(new Set(kochOrder).size, 40);
  assert.match(receivePrompt('koch', { lesson: 2, count: 3, size: 4 }, random),
    /^[KMR]{4}( [KMR]{4}){2}$/u);
});

test('guided Koch rounds progress from pairs to five-character groups', () => {
  for (const [lesson, count, size] of [[1, 5, 2], [2, 5, 2], [3, 2, 5], [5, 2, 5], [6, 5, 5], [39, 5, 5]]) {
    const format = kochRoundFormat(lesson);
    assert.deepEqual(format, { count, size });
    const prompt = receivePrompt('koch', { lesson, ...format }, random);
    const result = prompt.split(' ');
    assert.equal(result.length, count);
    assert.ok(result.every(group => group.length === size));
    assert.ok([...result.join('')].every(character => lessonCharacters(lesson).includes(character)));
    assert.equal(sendingPrompt({ kochLesson: lesson, ...format }, random), prompt);
  }
});

test('listening and sending prompts respect their selected formats', () => {
  const options = { alphabet: 'digits', count: 3, size: 2 };
  assert.match(receivePrompt('recognize', options, random), /^\d$/u);
  assert.match(receivePrompt('groups', options, random), /^\d\d \d\d \d\d$/u);
  assert.match(sendingPrompt(options, random), /^\d\d \d\d \d\d$/u);
  assert.match(receivePrompt('words', options, random), /^[A-Z]+( [A-Z]+){2}$/u);
  assert.match(receivePrompt('callsigns', options, random), /^(?:[A-Z]{1,2}\d[A-Z]{2,3} ){2}[A-Z]{1,2}\d[A-Z]{2,3}$/u);
  assert.equal(receivePrompt('custom', { custom: 'cq\nKQ4TIV/p?' }), 'CQ KQ4TIV/P?');
  assert.throws(() => receivePrompt('custom', { custom: ' ' }), RangeError);
  assert.throws(() => receivePrompt('custom', { custom: 'CQ ✨' }), SyntaxError);
});

test('head copy sends one group from the selected character set or Koch lesson', () => {
  assert.equal(receivePrompt('head', { alphabet: 'digits', count: 5, size: 2 }, random), '99');
  assert.match(receivePrompt('head', { alphabet: 'digits', kochLesson: 3, count: 5, size: 4 }, random), /^[KMRS]{4}$/u);
});

test('QSO turns use a consistent simulated station, report, and operator', () => {
  const exchange = qsoExchange(' kq4tiv/p ', random);
  assert.equal(exchange.length, 3);
  const station = exchange[0].heard.split(' ')[3];
  assert.notEqual(station, 'KQ4TIV/P');
  assert.equal(exchange[0].reply, `${station} DE KQ4TIV/P K`);
  assert.match(exchange[1].heard, /UR RST \d{3} NAME [A-Z]+ QTH [A-Z]+ K$/u);
  assert.match(exchange[1].reply, /UR RST 599 K$/u);
  assert.ok(exchange[2].heard.endsWith(station));
  for (const { heard, reply } of exchange) {
    assert.equal(decodeMorse(encodeMorse(heard)), heard);
    assert.equal(decodeMorse(encodeMorse(reply)), reply);
  }
  assert.throws(() => qsoExchange('BAD CALL'), RangeError);
});

test('copy scoring ignores whitespace and case, and aligns deletions and insertions', () => {
  assert.deepEqual(scoreCopy('CQ KQ4TIV', 'cqkq4 tiv'), { errors: 0, accuracy: 100 });
  assert.deepEqual(scoreCopy('ABCDE', 'ABDE'), { errors: 1, accuracy: 80 });
  assert.deepEqual(scoreCopy('ABC', 'ABXC'), { errors: 1, accuracy: 75 });
  assert.deepEqual(scoreCopy('ABCDE', 'ABXDE'), { errors: 1, accuracy: 80 });
  assert.deepEqual(scoreCopy('A', ''), { errors: 1, accuracy: 0 });
});
