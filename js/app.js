import { defaultAudio, MorsePlayer } from './core/audio.js';
import { decodeMorse, encodeMorse } from './core/morse.js';
import { buildTimeline, defaultTiming, getTiming } from './core/timing.js';
import { mountKeyer } from './keyer-console.js';

const text = document.getElementById('text');
const morse = document.getElementById('morse');
const inputError = document.getElementById('input-error');
const play = document.getElementById('play');
const stop = document.getElementById('stop');
const status = document.getElementById('playback-status');

const sliderSettings = [
  { key: 'characterWpm', id: 'character-wpm', initial: defaultTiming.characterWpm, format: value => `${value} WPM` },
  { key: 'effectiveWpm', id: 'effective-wpm', initial: defaultTiming.effectiveWpm, format: value => `${value} WPM` },
  { key: 'frequency', id: 'frequency', initial: defaultAudio.frequency, format: value => `${value} Hz` },
  { key: 'volume', id: 'volume', initial: defaultAudio.volume * 100, format: value => `${value}%` },
  { key: 'characterSpacing', id: 'character-spacing', initial: defaultTiming.characterSpacing, format: value => `${value.toFixed(1)}×` },
].map(setting => ({
  ...setting,
  input: document.getElementById(setting.id),
  output: document.getElementById(`${setting.id}-value`),
}));

const storageKey = 'cw-practice.engine-settings.v1';
const player = new MorsePlayer();
let settings;
let playable = false;
let playing = false;
let request = 0;

function refreshControls() {
  play.disabled = playing || !playable;
  stop.disabled = !playing;
}

function refreshConversion(source, destination, convert) {
  inputError.textContent = '';
  source.removeAttribute('aria-invalid');
  destination.removeAttribute('aria-invalid');

  try {
    const converted = convert(source.value);
    if (converted.length > destination.maxLength) {
      throw new RangeError(`Limit the message to ${text.maxLength} text characters.`);
    }
    destination.value = converted;
    playable = Boolean(converted);
  } catch (error) {
    destination.value = '';
    playable = false;
    source.setAttribute('aria-invalid', 'true');
    inputError.textContent = error.message;
  }
  refreshControls();
}

function refreshSettings() {
  const [character, effective] = sliderSettings;
  const previousEffectiveWpm = effective.input.valueAsNumber;
  effective.input.max = character.input.value;
  effective.input.valueAsNumber = Math.min(previousEffectiveWpm, character.input.valueAsNumber);
  settings = Object.fromEntries(sliderSettings.map(({ key, input, output, format }) => {
    const value = input.valueAsNumber;
    const label = format(value);
    input.setAttribute('aria-valuetext', label);
    output.value = label;
    return [key, value];
  }));

  for (const [name, seconds] of Object.entries(getTiming(settings))) {
    document.getElementById(name).textContent = (1000 * seconds).toFixed(1);
  }
}

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Keep the in-memory settings available when storage fails.
  }
}

function loadSettings() {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    // The console also runs with storage disabled or an invalid saved value.
  }

  for (const { key, input, initial } of sliderSettings) {
    const value = stored?.[key];
    input.valueAsNumber = Number.isFinite(value) ? value : initial;
    if (key === 'characterWpm') sliderSettings[1].input.max = input.value;
    input.addEventListener('input', () => {
      refreshSettings();
      if (key === 'volume') player.setVolume(settings.volume / 100);
      saveSettings();
    });
  }
  refreshSettings();
}

function finishPlayback(message) {
  playing = false;
  status.textContent = message;
  refreshControls();
}

play.addEventListener('click', async () => {
  stopKeying();
  const attempt = ++request;
  playing = true;
  status.textContent = 'Starting audio…';
  refreshControls();

  try {
    const timeline = buildTimeline(morse.value, settings);
    const started = await player.play(timeline, {
      frequency: settings.frequency,
      volume: settings.volume / 100,
    }, () => {
      if (attempt === request) finishPlayback('Playback complete.');
    });
    if (attempt !== request || !playing) return;
    if (started) status.textContent = 'Playing…';
    else finishPlayback('');
  } catch (error) {
    if (attempt === request) finishPlayback(error.message);
  }
});

function stopPlayback() {
  request += 1;
  player.stop();
  finishPlayback('Stopped.');
}

stop.addEventListener('click', stopPlayback);
text.addEventListener('input', () => refreshConversion(text, morse, encodeMorse));
morse.addEventListener('input', () => refreshConversion(morse, text, decodeMorse));
loadSettings();
refreshConversion(text, morse, encodeMorse);

const stopKeying = mountKeyer({
  getSignal: () => ({ ...settings, volume: settings.volume / 100 }),
  onEnable: () => {
    if (playing) stopPlayback();
  },
  onCalibrated: wpm => {
    sliderSettings[0].input.valueAsNumber = wpm;
    refreshSettings();
    saveSettings();
  },
});
