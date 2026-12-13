import assert from 'node:assert/strict';
import test from 'node:test';

import { analyzeCopy, receivePrompt } from '../js/core/practice.js';
import { decodeProgress, encodeProgress, mergeProgress, recognitionWeights, summarizeProgress } from '../js/core/progress.js';

function attempt(fields = {}) {
  return {
    id: 'one', at: 1000, mode: 'recognize', sending: false, length: 1, errors: 1, responseMs: 500,
    characters: [{ character: 'A', seen: 1, misses: 1 }], ...fields,
  };
}

test('character scoring attributes omissions and substitutions to expected characters', () => {
  const { accuracy, errors, characters } = analyzeCopy('ABCDE', 'ABXE');
  assert.equal(accuracy, 60);
  assert.equal(errors, 2);
  assert.deepEqual(characters.filter(entry => entry.misses).map(entry => entry.character), ['C', 'D']);
  const insertion = analyzeCopy('ABC', 'ABXC');
  assert.equal(insertion.errors, 1);
  assert.ok(insertion.characters.every(entry => entry.misses === 0));
  assert.deepEqual(analyzeCopy('AAA', 'AA').characters, [{ character: 'A', seen: 3, misses: 1 }]);
});

test('summary weights accuracy by character count and averages only timed attempts', () => {
  const sent = attempt({
    id: 'two', mode: 'send', sending: true, length: 3, errors: 0, responseMs: null,
    characters: [{ character: 'A', seen: 3, misses: 0 }],
  });
  assert.deepEqual(summarizeProgress([attempt(), sent]), {
    accuracy: 75, responseMs: 500, characters: [{ character: 'A', seen: 4, misses: 1 }],
  });
  assert.equal(summarizeProgress([sent]).responseMs, null);
});

test('export round trips and import merges by ID while rejecting malformed records', () => {
  const first = attempt();
  const recent = attempt({ id: 'two', at: 2000 });
  const input = decodeProgress(encodeProgress([first, recent, first]));
  assert.deepEqual(mergeProgress([first], input), [recent, first]);
  assert.throws(() => decodeProgress('{"version":2,"attempts":[]}'), TypeError);
  assert.throws(() => decodeProgress(encodeProgress([attempt({ errors: 2 })])), TypeError);
  assert.throws(() => decodeProgress(encodeProgress([attempt({
    characters: [{ character: 'A', seen: 1, misses: 2 }],
  })])), TypeError);
});

test('adaptive recognition weights previously missed receive characters within the selected alphabet', () => {
  const weights = recognitionWeights([attempt(), attempt({ sending: true, responseMs: null })]);
  assert.equal(weights.get('A'), 1 + 4 / 3);
  assert.equal(receivePrompt('recognize', { alphabet: 'letters' }, () => 0.06), 'B');
  assert.equal(receivePrompt('recognize', { alphabet: 'letters', recognitionWeights: weights }, () => 0.06), 'A');
  assert.equal(receivePrompt('recognize', { alphabet: 'digits', recognitionWeights: weights }, () => 0.06), '0');
});
