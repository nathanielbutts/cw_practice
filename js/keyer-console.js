import { Sidetone } from './core/audio.js';
import { LiveDecoder } from './core/decoder.js';
import { PaddleKeyer, calibrateWpm, classifyClosure } from './core/keyer.js';
import { mountKeyerRecording } from './keyer-recording.js';

const paddleKeys = new Map([['KeyZ', '.'], ['KeyX', '-']]);
const sampleCount = 5;

function keyboardCode(event) {
  if (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') return 'Space';
  if (paddleKeys.has(event.code)) return event.code;
  if (event.key.toLowerCase() === 'z') return 'KeyZ';
  if (event.key.toLowerCase() === 'x') return 'KeyX';
  return event.code;
}

function eventTime(event) {
  const now = performance.now();
  return event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now;
}

export function mountKeyer({ initialMode, getSignal, onEnable, onCalibrated, onModeChanged }) {
  const mode = document.getElementById('keyer-mode');
  const capture = document.getElementById('keyer-capture');
  const calibrate = document.getElementById('keyer-calibrate');
  const clear = document.getElementById('keyer-clear');
  const hint = document.getElementById('keyer-hint');
  const status = document.getElementById('keyer-status');
  const output = document.getElementById('keyer-text');
  const last = document.getElementById('keyer-last');
  const padGroup = document.querySelector('.key-pads');
  const pads = [
    ['straight', document.getElementById('pad-straight')],
    ['.', document.getElementById('pad-dit')],
    ['-', document.getElementById('pad-dah')],
  ];
  if ([...mode.options].some(option => option.value === initialMode)) mode.value = initialMode;
  const sidetone = new Sidetone();
  const held = new Map();
  let dit;
  let straightStart;
  let samples;
  let pending = false;
  let restoreSession;
  let active = false;
  let request = 0;
  const recorder = mountKeyerRecording(sidetone, {
    startKeying: async () => {
      if (!active) {
        await arm(false, true);
        return;
      }
      capture.focus({ preventScroll: true });
      try { await recorder.attach(); } catch (error) { recorder.fail(error.message); }
    },
    stopKeying: () => disarm(),
  });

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
    calibrate.parentElement.hidden = !straight;
    for (const [element, pad] of pads) pad.hidden = (element === 'straight') !== straight;
    hint.textContent = straight
      ? 'Hold the pad, press Space, or use the XIAO in Straight mode. Escape stops keying.'
      : 'Hold the pads, use Z for dit and X for dah, or use the XIAO in Paddle mode. Escape stops keying.';
  }

  function updatePads() {
    const down = new Set(held.values());
    for (const [element, pad] of pads) {
      pad.disabled = !active;
      pad.toggleAttribute('data-held', down.has(element));
    }
  }

  function disarm(message = 'Keying off.') {
    if (!active && !pending) return;
    request += 1;
    pending = false;
    active = false;
    if (straightStart === undefined) decoder.flushCompleted();
    samples = undefined;
    straightStart = undefined;
    held.clear();
    paddles.reset();
    decoder.reset();
    recorder.finish(sidetone.stop());
    capture.textContent = 'Enable keying';
    capture.setAttribute('aria-pressed', 'false');
    restoreSession?.();
    restoreSession = undefined;
    status.textContent = message;
    updatePads();
  }

  async function arm(calibrating = false, recording = false) {
    const attempt = ++request;
    pending = true;
    restoreSession ??= onEnable();
    capture.focus({ preventScroll: true });
    try {
      await sidetone.unlock();
      if (attempt !== request) return;
      const { characterWpm } = getSignal();
      dit = 1200 / characterWpm;
      decoder.configure(dit);
      paddles.configure(mode.value, dit);
      sidetone.start();
      if (recording) await recorder.attach();
      if (attempt !== request) return;
      active = true;
      pending = false;
      samples = calibrating ? [] : undefined;
      capture.textContent = 'Stop keying';
      capture.setAttribute('aria-pressed', 'true');
      status.textContent = calibrating ? `Send ${sampleCount} comfortable dits (0/${sampleCount}).` : `Keying at ${characterWpm} WPM.`;
      updatePads();
    } catch (error) {
      if (attempt === request) {
        if (recording) recorder.fail(error.message);
        disarm(error.message);
      }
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
    if (pressed && (event.ctrlKey || event.metaKey || event.altKey)) return;
    const code = keyboardCode(event);
    const straight = mode.value === 'straight';
    const element = straight ? code === 'Space' && 'straight' : paddleKeys.get(code);
    if (!element) return;
    event.preventDefault();
    if (!active || event.repeat) return;
    if (pressed) pressInput(code, element, eventTime(event));
    else releaseInput(code, eventTime(event));
  }

  function pressInput(id, element, at) {
    if (held.has(id)) return;
    const alreadyHeld = [...held.values()].includes(element);
    held.set(id, element);
    if (alreadyHeld) return;
    if (element === 'straight') {
      straightStart = at;
      if (!samples) decoder.begin(at);
      sidetone.sound(getSignal());
    } else {
      paddles.press(element);
    }
    updatePads();
  }

  function releaseInput(id, at) {
    const element = held.get(id);
    if (!held.delete(id) || [...held.values()].includes(element)) return;
    if (element === 'straight') finishStraight(at);
    else paddles.release(element);
    updatePads();
  }

  for (const [element, pad] of pads) {
    pad.addEventListener('pointerdown', event => {
      if (!active || event.button !== 0) return;
      event.preventDefault();
      pad.setPointerCapture(event.pointerId);
      capture.focus({ preventScroll: true });
      pressInput(event.pointerId, element, eventTime(event));
    });
    pad.addEventListener('pointerup', event => releaseInput(event.pointerId, eventTime(event)));
    function cancelPointer(event) {
      if (!held.has(event.pointerId)) return;
      if (recorder.isRecording()) releaseInput(event.pointerId, eventTime(event));
      else disarm();
    }
    for (const name of ['pointercancel', 'lostpointercapture']) {
      pad.addEventListener(name, cancelPointer);
    }
  }
  for (const name of ['selectstart', 'contextmenu']) {
    padGroup.addEventListener(name, event => event.preventDefault());
  }

  mode.addEventListener('change', () => {
    disarm();
    updateMode();
    onModeChanged(mode.value);
  });
  capture.addEventListener('click', () => {
    if (active || pending) disarm();
    else void arm();
  });
  capture.addEventListener('keydown', event => handleKey(event, true));
  capture.addEventListener('keyup', event => handleKey(event, false));
  capture.addEventListener('blur', event => {
    // A touch on iOS can blur the capture button without moving focus to a pad.
    // Release any held keyboard keys, but let the touch and the recording continue.
    const touchingPad = padGroup.contains(event.relatedTarget) || [...held.keys()].some(id => typeof id === 'number');
    if (!touchingPad && !recorder.isRecording()) {
      disarm();
      return;
    }
    const at = eventTime(event);
    for (const id of held.keys()) {
      if (typeof id === 'string') releaseInput(id, at);
    }
  });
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
