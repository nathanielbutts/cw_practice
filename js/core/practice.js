import { decodeMorse, encodeMorse } from './morse.js';

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const digits = '0123456789';
export const alphabets = { letters, digits, mixed: letters + digits };
export const kochOrder = 'KMRSUAPTLOWI.NJEF0Y,VG5/Q9ZH38B?427C1D6X';
export const kochPass = 90;

const words = [
  'ABOUT', 'AFTER', 'AGAIN', 'ALONG', 'AROUND', 'BETTER', 'BOTH', 'BUILD',
  'CALL', 'CHANGE', 'CITY', 'CLEAR', 'CLOCK', 'CODE', 'COME', 'COPY',
  'EARLY', 'EARTH', 'EVERY', 'FIELD', 'FIRST', 'FOUND', 'FROM', 'GOOD',
  'HAND', 'HEAR', 'HOME', 'HOUSE', 'JUST', 'KEY', 'KIND', 'KNOW',
  'LEARN', 'LIGHT', 'LINE', 'LISTEN', 'LONG', 'LOOK', 'MAKE', 'MORE',
  'NAME', 'NEAR', 'NEXT', 'NIGHT', 'NORTH', 'ONCE', 'OPEN', 'OTHER',
  'PARK', 'PLACE', 'POINT', 'POWER', 'RADIO', 'RAIN', 'READY', 'RIVER',
  'RIGHT', 'ROUND', 'SEND', 'SIGNAL', 'SOUTH', 'STILL', 'SOUND', 'START',
  'STATION', 'THERE', 'THING', 'TIME', 'UNDER', 'VOICE', 'WATER', 'WIND',
  'WEEK', 'WELL', 'WHERE', 'WIDE', 'WORD', 'WORK', 'WORLD', 'WRITE',
];

const prefixes = ['K', 'N', 'W', 'KA', 'KB', 'KC', 'KD', 'KE', 'KF', 'KG', 'KI', 'KM', 'KN', 'NQ', 'WA', 'WB', 'AC'];
const stations = [
  { name: 'PAT', city: 'TULSA', report: '579' },
  { name: 'SAM', city: 'RENO', report: '559' },
  { name: 'LEE', city: 'AKRON', report: '599' },
  { name: 'KIM', city: 'SALEM', report: '569' },
];

const take = (list, random) => list[Math.floor(random() * list.length)];
const countOf = (count, make) => Array.from({ length: count }, make);

export function lessonCharacters(lesson) {
  return kochOrder.slice(0, lesson + 1);
}

export function kochRoundFormat(lesson) {
  if (lesson <= 2) return { count: 5, size: 2 };
  if (lesson <= 5) return { count: 2, size: 5 };
  return { count: 5, size: 5 };
}

function groups(characters, count, size, random) {
  return countOf(count, () => countOf(size, () => take(characters, random)).join('')).join(' ');
}

function callsign(random) {
  const prefix = take(prefixes, random);
  const suffix = prefix.length === 1 ? take([2, 3], random) : 3;
  return prefix + take(digits, random) + groups(letters, 1, suffix, random);
}

export function receivePrompt(mode, { lesson, alphabet, count, size, custom, recognitionWeights, kochLesson }, random = Math.random) {
  const characters = alphabets[alphabet];
  switch (mode) {
    case 'koch': return groups(lessonCharacters(lesson), count, size, random);
    case 'head': return groups(kochLesson === undefined ? characters : lessonCharacters(kochLesson), 1, size, random);
    case 'recognize': {
      if (!recognitionWeights) return take(characters, random);
      const weights = [...characters].map(character => recognitionWeights.get(character) ?? 1);
      let choice = random() * weights.reduce((sum, weight) => sum + weight, 0);
      return [...characters].find((_, index) => (choice -= weights[index]) < 0) ?? characters.at(-1);
    }
    case 'groups': return groups(characters, count, size, random);
    case 'words': return countOf(count, () => take(words, random)).join(' ');
    case 'callsigns': return countOf(count, () => callsign(random)).join(' ');
    case 'custom': {
      const prompt = decodeMorse(encodeMorse(custom));
      if (!prompt) throw new RangeError('Enter text to play.');
      return prompt;
    }
    default: throw new RangeError('Choose a listening exercise.');
  }
}

export function sendingPrompt({ alphabet, count, size, kochLesson }, random = Math.random) {
  const characters = kochLesson === undefined ? alphabets[alphabet] : lessonCharacters(kochLesson);
  return groups(characters, count, size, random);
}

export function qsoExchange(operator, random = Math.random) {
  operator = operator.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}(?:\/[A-Z0-9]{1,4})?$/u.test(operator) ||
      !/[A-Z]/u.test(operator) || !/\d/u.test(operator)) {
    throw new RangeError('Enter a callsign such as KQ4TIV.');
  }

  const generated = callsign(random);
  const station = generated === operator ? generated.slice(0, -1) + (generated.endsWith('A') ? 'B' : 'A') : generated;
  const { name, city, report } = take(stations, random);
  return [
    { heard: `CQ CQ DE ${station} ${station} K`, reply: `${station} DE ${operator} K` },
    {
      heard: `${operator} DE ${station} UR RST ${report} NAME ${name} QTH ${city} K`,
      reply: `${station} DE ${operator} UR RST 599 K`,
    },
    { heard: `R TNX FER QSO 73 DE ${station}`, reply: `TNX 73 DE ${operator}` },
  ];
}

export function analyzeCopy(expected, submitted) {
  const normalize = value => Array.from(value.toUpperCase().replace(/\s+/gu, ''));
  const answer = normalize(expected);
  const copy = normalize(submitted);
  const matrix = Array.from({ length: answer.length + 1 }, (_, index) => [index]);
  matrix[0] = Array.from({ length: copy.length + 1 }, (_, index) => index);
  const characters = new Map();
  for (let row = 1; row <= answer.length; row++) {
    const character = answer[row - 1];
    if (!characters.has(character)) characters.set(character, { character, seen: 0, misses: 0 });
    characters.get(character).seen++;
    for (let column = 1; column <= copy.length; column++) {
      const substitution = Number(character !== copy[column - 1]);
      matrix[row][column] = Math.min(matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1, matrix[row - 1][column - 1] + substitution);
    }
  }
  let row = answer.length;
  let column = copy.length;
  const errors = matrix[row][column];
  while (row > 0) {
    const character = answer[row - 1];
    const substitution = Number(character !== copy[column - 1]);
    if (column > 0 && matrix[row][column] === matrix[row - 1][column - 1] + substitution) {
      characters.get(character).misses += substitution;
      row--;
      column--;
    } else if (matrix[row][column] === matrix[row - 1][column] + 1) {
      characters.get(character).misses++;
      row--;
    } else {
      column--;
    }
  }
  const length = Math.max(answer.length, copy.length);
  const accuracy = length ? 100 * (length - errors) / length : 100;
  return { errors, accuracy, length, characters: [...characters.values()] };
}

export function scoreCopy(expected, submitted) {
  const { errors, accuracy } = analyzeCopy(expected, submitted);
  return { errors, accuracy };
}
