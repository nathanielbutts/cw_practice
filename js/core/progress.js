export const practiceModes = {
  koch: 'Koch lessons',
  recognize: 'Character recognition',
  head: 'Head copy',
  groups: 'Random groups',
  words: 'Words',
  callsigns: 'Callsigns',
  qso: 'Simulated QSO',
  send: 'Sending practice',
  custom: 'Custom text',
};

const version = 1;
const isCount = value => Number.isSafeInteger(value) && value >= 0;

function readAttempt(attempt) {
  if (!attempt || typeof attempt.id !== 'string' || !attempt.id ||
      !Number.isFinite(attempt.at) || !Number.isFinite(new Date(attempt.at).getTime()) ||
      !Object.hasOwn(practiceModes, attempt.mode) || typeof attempt.sending !== 'boolean' ||
      !isCount(attempt.length) || !attempt.length || !isCount(attempt.errors) || attempt.errors > attempt.length ||
      (attempt.responseMs !== null && (!isCount(attempt.responseMs) || attempt.sending)) ||
      !Array.isArray(attempt.characters)) {
    throw new TypeError('This file contains an invalid practice attempt.');
  }
  const seenCharacters = new Set();
  let totalSeen = 0;
  let totalMisses = 0;
  const characters = attempt.characters.map(entry => {
    if (!entry || typeof entry.character !== 'string' || !/^\S$/u.test(entry.character) ||
        seenCharacters.has(entry.character) || !isCount(entry.seen) || !entry.seen ||
        !isCount(entry.misses) || entry.misses > entry.seen) {
      throw new TypeError('This file contains invalid character counts.');
    }
    seenCharacters.add(entry.character);
    totalSeen += entry.seen;
    totalMisses += entry.misses;
    return { character: entry.character, seen: entry.seen, misses: entry.misses };
  });
  if (!totalSeen || totalSeen > attempt.length || totalMisses > attempt.errors) {
    throw new TypeError('This file contains invalid character counts.');
  }
  const { id, at, mode, sending, length, errors, responseMs } = attempt;
  return { id, at, mode, sending, length, errors, responseMs, characters };
}

export function encodeProgress(attempts) {
  return JSON.stringify({ version, attempts });
}

export function decodeProgress(file) {
  const data = JSON.parse(file);
  if (data?.version !== version || !Array.isArray(data.attempts)) {
    throw new TypeError('Choose a CW Trainer progress export.');
  }
  return data.attempts.map(readAttempt);
}

export function mergeProgress(current, imported) {
  const byId = new Map(current.map(attempt => [attempt.id, attempt]));
  for (const attempt of imported) {
    if (!byId.has(attempt.id)) byId.set(attempt.id, attempt);
  }
  return [...byId.values()].sort((a, b) => b.at - a.at);
}

export function summarizeProgress(attempts) {
  const characters = new Map();
  let length = 0;
  let errors = 0;
  let timed = 0;
  let responseMs = 0;
  for (const attempt of attempts) {
    length += attempt.length;
    errors += attempt.errors;
    if (attempt.responseMs !== null) {
      timed++;
      responseMs += attempt.responseMs;
    }
    for (const entry of attempt.characters) {
      if (!characters.has(entry.character)) characters.set(entry.character, { character: entry.character, seen: 0, misses: 0 });
      const total = characters.get(entry.character);
      total.seen += entry.seen;
      total.misses += entry.misses;
    }
  }
  return {
    accuracy: length ? 100 * (length - errors) / length : null,
    responseMs: timed ? responseMs / timed : null,
    characters: [...characters.values()]
      .filter(entry => entry.misses)
      .sort((a, b) => b.misses - a.misses || b.misses / b.seen - a.misses / a.seen ||
        a.character.localeCompare(b.character)),
  };
}

export function recognitionWeights(attempts) {
  const recentListening = attempts.filter(attempt => !attempt.sending).slice(0, 100);
  return new Map(summarizeProgress(recentListening).characters.map(({ character, seen, misses }) =>
    [character, 1 + 4 * misses / (seen + 2)]));
}
