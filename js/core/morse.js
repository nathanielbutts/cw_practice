const codes = Object.freeze({
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.',
  '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-',
  '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.',
  '$': '...-..-', '@': '.--.-.',
});

const characters = new Map(Object.entries(codes).map(([character, code]) => [code, character]));

/** Encode with a space between characters and a slash between words. */
export function encodeMorse(text) {
  const trimmed = text.trim();
  if (!trimmed) return '';

  return trimmed.split(/\s+/u).map(word => Array.from(word, character => {
    const upper = character.toUpperCase();
    const code = codes[upper];
    if (!code) throw new SyntaxError(`Unsupported text character: ${JSON.stringify(character)}.`);
    return code;
  }).join(' ')).join(' / ');
}

/** Parse slash-separated words or words separated by three or more spaces. */
export function parseMorse(morse) {
  const trimmed = morse.trim();
  if (!trimmed) return [];

  return trimmed.split(/\s*\/\s*|(?: {3,}|[\t\r\n])\s*/u).map(word => {
    const letters = word.trim().split(/\s+/u);
    for (const code of letters) {
      if (!characters.has(code)) {
        const message = code ? `Unknown Morse character: ${code}.` : 'Expected a Morse word between separators.';
        throw new SyntaxError(message);
      }
    }
    return letters;
  });
}

export function decodeMorse(morse) {
  return parseMorse(morse).map(word => word.map(code => characters.get(code)).join('')).join(' ');
}
