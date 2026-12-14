import { makeWave } from './core/wave.js';

export function mountKeyerRecording(sidetone, { startKeying, stopKeying }) {
  const start = document.getElementById('keyer-record');
  const stop = document.getElementById('keyer-record-stop');
  const download = document.getElementById('keyer-record-download');
  const status = document.getElementById('keyer-record-status');
  let take;
  let saved;

  function render(message) {
    status.textContent = message;
    start.disabled = Boolean(take);
    stop.disabled = !take || take.stopping;
    download.disabled = !saved || Boolean(take);
  }

  function release(active) {
    active.tap?.disconnect();
    active.ready?.();
    if (take === active) take = undefined;
  }

  async function attach() {
    const active = take;
    const tap = await sidetone.recordingTap();
    if (!tap || take !== active) {
      tap?.disconnect();
      return;
    }
    active.tap = tap;
    const ready = new Promise(resolve => { active.ready = resolve; });
    const chunks = [];
    tap.node.port.onmessage = ({ data }) => {
      if (take !== active) return;
      if (data.ready) {
        if (!active.stopping) render('Recording sidetone…');
        active.ready();
        return;
      }
      if (data.samples) {
        chunks.push(data.samples);
        return;
      }
      release(active);
      try {
        const { blob, frames, audible } = makeWave(chunks, tap.sampleRate, data.frames);
        if (!audible) {
          render('No audible sidetone was captured. Check the sidetone volume and try again.');
          return;
        }
        const stamp = new Date(active.started).toISOString().replace(/[:.]/gu, '-');
        saved = { blob, name: `cw-keyer-${stamp}.wav` };
        render(`Take ready · ${(frames / tap.sampleRate).toFixed(1)} s. Download the WAV to keep it.`);
      } catch (error) {
        render(error.message);
      }
    };
    tap.node.addEventListener('processorerror', () => {
      if (take !== active) return;
      release(active);
      render('Recording stopped because the browser audio processor failed.');
    }, { once: true });
    await ready;
  }

  function finish(endTime) {
    const active = take;
    if (!active || active.stopping) return;
    if (!active.tap || endTime === undefined) {
      release(active);
      render('Recording cancelled.');
      return;
    }
    active.stopping = true;
    render('Finishing recording…');
    active.tap.node.port.postMessage({ endFrame: Math.round(endTime * active.tap.sampleRate) });
  }

  start.addEventListener('click', () => {
    if (take) return;
    take = { started: Date.now(), stopping: false };
    render('Preparing recorder…');
    void startKeying();
  });
  for (const button of [start, stop]) {
    button.addEventListener('pointerdown', event => {
      if (event.button === 0) event.preventDefault();
    });
  }
  stop.addEventListener('click', () => stopKeying());
  download.addEventListener('click', () => {
    if (!saved) return;
    const url = URL.createObjectURL(saved.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = saved.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {
    attach, finish,
    isRecording: () => Boolean(take && !take.stopping),
    fail(message) {
      if (take) release(take);
      render(message);
    },
  };
}
