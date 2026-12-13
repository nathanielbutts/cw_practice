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

function groups(characters, count, size, random) {
  return countOf(count, () => countOf(size, () => take(characters, random)).join('')).join(' ');
}

function callsign(random) {
  const prefix = take(prefixes, random);
  const suffix = prefix.length === 1 ? take([2, 3], random) : 3;
  return prefix + take(digits, random) + groups(letters, 1, suffix, random);
}

export function receivePrompt(mode, { lesson, alphabet, count, size, custom }, random = Math.random) {
  const characters = alphabets[alphabet];
  switch (mode) {
    case 'koch': return groups(lessonCharacters(lesson), count, size, random);
    case 'recognize': return take(characters, random);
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

export function sendingPrompt({ alphabet, count, size }, random = Math.random) {
  return groups(alphabets[alphabet], count, size, random);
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

export function scoreCopy(expected, submitted) {
  const normalize = value => Array.from(value.toUpperCase().replace(/\s+/gu, ''));
  const answer = normalize(expected);
  const copy = normalize(submitted);
  let row = Array.from({ length: copy.length + 1 }, (_, index) => index);
  answer.forEach((character, index) => {
    const next = [index + 1];
    copy.forEach((entry, offset) => {
      next.push(Math.min(row[offset + 1] + 1, next[offset] + 1, row[offset] + Number(entry !== character)));
    });
    row = next;
  });
  const errors = row[copy.length];
  const length = Math.max(answer.length, copy.length);
  return { errors, accuracy: length ? 100 * (length - errors) / length : 100 };
}
