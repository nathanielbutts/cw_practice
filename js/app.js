import { defaultAudio, MorsePlayer, useMediaAudio } from './core/audio.js';
import { decodeMorse, encodeMorse } from './core/morse.js';
import { buildTimeline, defaultTiming, getTiming } from './core/timing.js';
import { mountNavigation, mountTheme } from './interface.js';
import { mountInstall } from './install.js';
import { mountKeyer } from './keyer-console.js';
import { mountPractice } from './practice-console.js';
import { mountProgress } from './progress-view.js';
import { mountReceive } from './receive-view.js';

const text = document.getElementById('text');
const morse = document.getElementById('morse');
const inputError = document.getElementById('input-error');
const play = document.getElementById('play');
const stop = document.getElementById('stop');
const stopGlobal = document.getElementById('stop-global');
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
  summary: document.getElementById(`summary-${setting.key}`),
}));

const storageKey = 'cw-practice.engine-settings.v1';
const player = new MorsePlayer();
let settings;
let playable = false;
let audio;
let request = 0;
let view = 'playback';
let theme;
let keyStyle;
let practicePreferences = {};

function refreshControls() {
  play.disabled = audio?.view === 'playback' || !playable;
  stop.disabled = audio?.view !== 'playback';
  stopGlobal.hidden = !audio || audio.view === view;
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
  settings = Object.fromEntries(sliderSettings.map(({ key, input, output, summary, format }) => {
    const value = input.valueAsNumber;
    const label = format(value);
    input.setAttribute('aria-valuetext', label);
    output.value = label;
    summary.textContent = label;
    return [key, value];
  }));

  for (const [name, seconds] of Object.entries(getTiming(settings))) {
    document.getElementById(name).textContent = (1000 * seconds).toFixed(1);
  }
}

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...settings, theme, keyStyle, practicePreferences }));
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

  theme = stored?.theme;
  keyStyle = stored?.keyStyle;
  practicePreferences = stored?.practicePreferences ?? {};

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

function finishAudio(message, completedAt = null) {
  const previous = audio;
  audio = undefined;
  clearTimeout(previous?.timer);
  previous?.restoreSession?.();
  previous?.update(message, false, false, completedAt);
  refreshControls();
}

function displayCountdown(secondsUntilStart, duration, attempt, update) {
  let shown;
  function tick() {
    if (attempt !== request || !audio) return;
    const remaining = secondsUntilStart();
    if (remaining <= 0) {
      update('Playing…', true);
      return;
    }
    const seconds = Math.min(duration, Math.ceil(remaining));
    if (seconds !== shown) {
      shown = seconds;
      update(`Starting in ${seconds}…`, true, true);
    }
    audio.timer = setTimeout(tick, Math.max(16, 1000 * (remaining - seconds + 1)));
  }
  tick();
}

async function playAudio(morseCode, owner, update, delaySeconds = 0, conditions) {
  stopAudio();
  stopKeying();
  const attempt = ++request;
  audio = { view: owner, update, restoreSession: useMediaAudio() };
  const countdown = delaySeconds > 0;
  update(countdown ? `Starting in ${delaySeconds}…` : 'Starting audio…', true, countdown);
  refreshControls();

  try {
    const timeline = buildTimeline(morseCode, settings);
    const started = await player.play(timeline, {
      frequency: settings.frequency,
      volume: settings.volume / 100,
      delaySeconds,
      conditions,
      onScheduled: countdown
        ? remaining => displayCountdown(remaining, delaySeconds, attempt, update) : undefined,
    }, () => {
      if (attempt === request) finishAudio('Playback complete.', performance.now());
    });
    if (attempt !== request || !audio) return;
    if (!started) finishAudio('');
    else if (!countdown) update('Playing…', true);
  } catch (error) {
    if (attempt === request) finishAudio(error.message);
  }
}

function stopAudio(owner) {
  if (!audio || (owner && audio.view !== owner)) return;
  request += 1;
  player.stop();
  finishAudio('Stopped.');
}

play.addEventListener('click', () => void playAudio(morse.value, 'playback', message => {
  status.textContent = message;
}));
stop.addEventListener('click', () => stopAudio('playback'));
stopGlobal.addEventListener('click', () => {
  stopAudio();
  document.querySelector('.navigation [aria-current="page"]').focus();
});
text.addEventListener('input', () => refreshConversion(text, morse, encodeMorse));
morse.addEventListener('input', () => refreshConversion(morse, text, decodeMorse));
loadSettings();
refreshConversion(text, morse, encodeMorse);

const stopKeying = mountKeyer({
  initialMode: keyStyle,
  getSignal: () => ({ ...settings, volume: settings.volume / 100 }),
  onEnable: () => {
    stopAudio();
    return useMediaAudio();
  },
  onCalibrated: wpm => {
    sliderSettings[0].input.valueAsNumber = wpm;
    refreshSettings();
    saveSettings();
  },
  onModeChanged: mode => {
    keyStyle = mode;
    saveSettings();
  },
});

const keyerHome = document.getElementById('view-keyer');
const practiceKeyer = document.getElementById('practice-keyer');
const keyerWorkspace = document.getElementById('keyer-workspace');
const keyerRecording = document.getElementById('keyer-recording');
const decoded = document.getElementById('keyer-text');
const lastDecoded = document.getElementById('keyer-last');
const drafts = new Map();
let needsPracticeKeyer = false;

function placeKeyer() {
  const host = view === 'practice' && needsPracticeKeyer ? practiceKeyer : keyerHome;
  if (keyerWorkspace.parentElement !== host) {
    stopKeying();
    drafts.set(keyerWorkspace.parentElement, [decoded.value, lastDecoded.textContent]);
    host.append(keyerWorkspace);
    [decoded.value, lastDecoded.textContent] = drafts.get(host) ?? ['', ''];
  }
  practiceKeyer.hidden = host !== practiceKeyer;
  keyerRecording.hidden = host !== keyerHome;
}

const progress = mountProgress();
const practice = mountPractice({
  recordAttempt: progress.record,
  getRecognitionWeights: progress.practiceWeights,
  getPreferences: () => practicePreferences,
  savePreferences: values => {
    practicePreferences = values;
    saveSettings();
  },
  play: (text, delaySeconds, conditions) => playAudio(encodeMorse(text), 'practice', practice.setPlayback, delaySeconds, conditions),
  stop: () => stopAudio('practice'),
  setKeyer: needed => {
    needsPracticeKeyer = needed;
    placeKeyer();
  },
  clearSending: () => {
    stopKeying();
    decoded.value = '';
    lastDecoded.textContent = '';
  },
  getSending: () => {
    stopKeying();
    return decoded.value;
  },
});

const receiver = mountReceive({ onStart: () => {
  stopAudio();
  stopKeying();
} });

mountTheme(theme, value => {
  theme = value;
  saveSettings();
});

mountNavigation(name => {
  if (view === 'keyer' || view === 'practice') stopKeying();
  if (view === 'receive') receiver.stop();
  view = name;
  placeKeyer();
  if (view === 'progress') progress.render();
  if (view === 'receive') receiver.show();
  refreshControls();
});

mountInstall();
