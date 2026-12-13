import { Sidetone } from './core/audio.js';
import { LiveDecoder } from './core/decoder.js';
import { PaddleKeyer, calibrateWpm, classifyClosure } from './core/keyer.js';

const paddleKeys = new Map([['KeyZ', '.'], ['KeyX', '-'], ['F9', '.'], ['F10', '-']]);
const frameKey = /^F(?:[1-9]|1[0-8])$/;
const sampleCount = 5;

function keyboardCode(event) {
  if (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') return 'Space';
  if (frameKey.test(event.key)) return event.key;
  if (paddleKeys.has(event.code)) return event.code;
  if (event.key.toLowerCase() === 'z') return 'KeyZ';
  if (event.key.toLowerCase() === 'x') return 'KeyX';
  return event.code;
}

export function mountKeyer({ getSignal, onEnable, onCalibrated }) {
  const mode = document.getElementById('keyer-mode');
  const capture = document.getElementById('keyer-capture');
  const calibrate = document.getElementById('keyer-calibrate');
  const clear = document.getElementById('keyer-clear');
  const hint = document.getElementById('keyer-hint');
  const status = document.getElementById('keyer-status');
  const output = document.getElementById('keyer-text');
  const last = document.getElementById('keyer-last');
  const sidetone = new Sidetone();
  const held = new Map();
  let dit;
  let straightStart;
  let samples;
  let pending = false;
  let active = false;
  let request = 0;

  const decoder = new LiveDecoder({
    onCharacter(character, symbols, wordBreak) {
      if (wordBreak && output.value) output.value += ' ';
      output.value += character;
      output.scrollTop = output.scrollHeight;
      last.textContent = `${symbols} → ${character}`;
    },
  });

  const paddles = new PaddleKeyer({
    onElement(element, start, duration) {
      sidetone.sound(getSignal(), duration / 1000);
      decoder.begin(start);
      decoder.finish(element, start + duration);
    },
  });

  function updateMode() {
    const straight = mode.value === 'straight';
    calibrate.disabled = !straight;
    hint.textContent = straight
      ? 'Hold Space or use the XIAO in Straight mode. Press Escape to stop keying.'
      : 'Z or XIAO F9 sends dits. X or XIAO F10 sends dahs. Press Escape to stop keying.';
  }

  function disarm(message = 'Keying off.') {
    if (!active && !pending) return;
    request += 1;
    pending = false;
    active = false;
    samples = undefined;
    straightStart = undefined;
    held.clear();
    paddles.reset();
    decoder.reset();
    sidetone.stop();
    capture.textContent = 'Enable keying';
    capture.setAttribute('aria-pressed', 'false');
    status.textContent = message;
  }

  async function arm(calibrating = false) {
    const attempt = ++request;
    pending = true;
    onEnable();
    capture.focus();
    try {
      await sidetone.unlock();
      if (attempt !== request) return;
      const { characterWpm } = getSignal();
      dit = 1200 / characterWpm;
      decoder.configure(dit);
      paddles.configure(mode.value, dit);
      sidetone.start();
      active = true;
      pending = false;
      samples = calibrating ? [] : undefined;
      capture.textContent = 'Stop keying';
      capture.setAttribute('aria-pressed', 'true');
      status.textContent = calibrating ? `Send ${sampleCount} comfortable dits (0/${sampleCount}).` : `Keying at ${characterWpm} WPM.`;
    } catch (error) {
      if (attempt === request) disarm(error.message);
    }
  }

  function finishStraight(at) {
    if (straightStart === undefined) return;
    const duration = Math.max(0, at - straightStart);
    straightStart = undefined;
    sidetone.silence();
    if (!samples) {
      decoder.finish(classifyClosure(duration, dit), at);
      return;
    }

    if (duration < 15 || duration > 300) {
      status.textContent = `Send a short dit (${samples.length}/${sampleCount} accepted).`;
      return;
    }
    samples.push(duration);
    if (samples.length < sampleCount) {
      status.textContent = `Send ${sampleCount} comfortable dits (${samples.length}/${sampleCount}).`;
      return;
    }
    const wpm = calibrateWpm(samples);
    samples = undefined;
    onCalibrated(wpm);
    dit = 1200 / wpm;
    decoder.configure(dit);
    status.textContent = `Calibrated to ${wpm} WPM.`;
  }

  function handleKey(event, pressed) {
    if (!active && !pending) return;
    if (pressed && event.key === 'Escape') {
      event.preventDefault();
      disarm();
      return;
    }
    const code = keyboardCode(event);
    const straight = mode.value === 'straight';
    const element = straight ? code === 'Space' && 'straight' : paddleKeys.get(code);
    if (!element && !(straight && frameKey.test(code))) return;
    event.preventDefault();
    if (!element || !active || event.repeat) return;
    const now = performance.now();
    const at = event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now;

    if (pressed) {
      if (held.has(code)) return;
      const alreadyHeld = [...held.values()].includes(element);
      held.set(code, element);
      if (alreadyHeld) return;
      if (straight) {
        straightStart = at;
        if (!samples) decoder.begin(at);
        sidetone.sound(getSignal());
      } else {
        paddles.press(element);
      }
    } else {
      if (!held.delete(code) || [...held.values()].includes(element)) return;
      if (straight) finishStraight(at);
      else paddles.release(element);
    }
  }

  mode.addEventListener('change', () => {
    disarm();
    updateMode();
  });
  capture.addEventListener('click', () => {
    if (active || pending) disarm();
    else void arm();
  });
  capture.addEventListener('keydown', event => handleKey(event, true));
  capture.addEventListener('keyup', event => handleKey(event, false));
  capture.addEventListener('blur', () => disarm());
  window.addEventListener('blur', () => disarm());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) disarm();
  });
  calibrate.addEventListener('click', () => void arm(true));
  clear.addEventListener('click', () => {
    output.value = '';
    last.textContent = '';
    decoder.reset();
  });
  updateMode();
  status.textContent = 'Keying off.';
  return disarm;
}
