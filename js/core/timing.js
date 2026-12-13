import { parseMorse } from './morse.js';

export const defaultTiming = Object.freeze({
  characterWpm: 20,
  effectiveWpm: 12,
  characterSpacing: 1,
});

/** Timing values are in seconds. WPM is based on the standard PARIS word. */
export function getTiming({
  characterWpm = defaultTiming.characterWpm,
  effectiveWpm = characterWpm,
  characterSpacing = defaultTiming.characterSpacing,
} = {}) {
  if (!Number.isFinite(characterWpm) || characterWpm <= 0 ||
      !Number.isFinite(effectiveWpm) || effectiveWpm <= 0 || effectiveWpm > characterWpm) {
    throw new RangeError('Choose positive speeds with effective WPM at or below character WPM.');
  }
  if (!Number.isFinite(characterSpacing) || characterSpacing <= 0) {
    throw new RangeError('Character spacing must be greater than zero.');
  }

  const dit = 1.2 / characterWpm;
  // PARIS plus its word gap has 31 fixed units and 19 adjustable spacing units.
  const spacingUnit = effectiveWpm === characterWpm ? dit : (60 / effectiveWpm - 31 * dit) / 19;

  return {
    dit,
    dah: 3 * dit,
    elementGap: dit,
    characterGap: 3 * spacingUnit * characterSpacing,
    wordGap: 7 * spacingUnit,
  };
}

/** Return a timeline of tone starts and lengths, with no trailing silence. */
export function buildTimeline(morse, options) {
  const words = parseMorse(morse);
  const timing = getTiming(options);
  const tones = [];
  let duration = 0;

  words.forEach((word, wordIndex) => {
    if (wordIndex > 0) duration += timing.wordGap;
    word.forEach((code, characterIndex) => {
      if (characterIndex > 0) duration += timing.characterGap;
      Array.from(code).forEach((element, elementIndex) => {
        if (elementIndex > 0) duration += timing.elementGap;
        const length = element === '.' ? timing.dit : timing.dah;
        tones.push({ start: duration, duration: length });
        duration += length;
      });
    });
  });

  return { tones, duration };
}
