import { receiveDefaults } from './core/receive.js';

const minFrequency = 200;
const maxFrequency = 1500;
const spectrumPeriod = 60;
const byId = name => document.getElementById(`receive-${name}`);

export function mountReceive({ onStart }) {
  const button = byId('start');
  const input = byId('device');
  const status = byId('status');
  const output = byId('text');
  const last = byId('last');
  const canvas = byId('spectrum');
  const graph = canvas.getContext('2d');
  const settings = Object.entries(receiveDefaults).map(([name, value]) => {
    const field = byId(name);
    field.value = value;
    return [name, field];
  });
  let run;
  let request = 0;

  const values = () => Object.fromEntries(settings.map(([name, field]) => [name, field.valueAsNumber]));

  function renderSettings() {
    const options = values();
    for (const [name, value] of Object.entries(options)) {
      const unit = { wpm: 'WPM', threshold: 'dBFS', frequency: 'Hz', bandwidth: 'Hz' }[name];
      byId(`${name}-value`).value = `${value} ${unit}`;
    }
    run?.decoder?.port.postMessage({ settings: options });
    if (!run?.decoder) drawSpectrum(options);
  }

  function drawSpectrum({ frequency, bandwidth }, bins, sampleRate) {
    if (!graph || !canvas.clientWidth) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const styles = getComputedStyle(canvas);
    const x = hz => (hz - minFrequency) * width / (maxFrequency - minFrequency);
    const bottom = height - 22 * ratio;
    graph.clearRect(0, 0, width, height);
    graph.fillStyle = styles.getPropertyValue('--selected');
    graph.fillRect(x(frequency - bandwidth / 2), 0, x(frequency + bandwidth / 2) - x(frequency - bandwidth / 2), bottom);
    graph.strokeStyle = styles.getPropertyValue('--line');
    graph.fillStyle = styles.getPropertyValue('--muted');
    graph.font = `${11 * ratio}px system-ui`;
    graph.textAlign = 'center';
    for (const hz of [300, 600, 900, 1200, 1400]) {
      graph.beginPath();
      graph.moveTo(x(hz), 0);
      graph.lineTo(x(hz), bottom);
      graph.stroke();
      graph.fillText(String(hz), x(hz), height - 7 * ratio);
    }
    if (!bins) return;
    const binWidth = sampleRate / (2 * bins.length);
    graph.beginPath();
    let first = true;
    for (let bin = Math.ceil(minFrequency / binWidth); bin * binWidth <= maxFrequency; bin++) {
      const strength = Math.max(0, Math.min(1, (bins[bin] + 95) / 75));
      const y = bottom * (1 - strength);
      if (first) graph.moveTo(x(bin * binWidth), y);
      else graph.lineTo(x(bin * binWidth), y);
      first = false;
    }
    graph.strokeStyle = styles.getPropertyValue('--accent');
    graph.lineWidth = 1.6 * ratio;
    graph.stroke();
  }

  function refreshInputs(devices, selected) {
    input.replaceChildren(new Option('Default audio input', ''));
    for (const device of devices.filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default')) {
      input.add(new Option(device.label || `Audio input ${input.options.length}`, device.deviceId));
    }
    if ([...input.options].some(option => option.value === selected)) input.value = selected;
  }

  function stop(message = 'Receiver off.') {
    request++;
    const active = run;
    run = undefined;
    clearTimeout(active?.timer);
    active?.stream?.getTracks().forEach(track => track.stop());
    if (active?.context && active.context.state !== 'closed') void active.context.close().catch(() => {});
    button.textContent = 'Start receiver';
    input.disabled = false;
    byId('level').textContent = '—';
    status.textContent = message;
    drawSpectrum(values());
  }

  function showSignal(active, analyser) {
    const bins = new Float32Array(analyser.frequencyBinCount);
    const waveform = new Float32Array(analyser.fftSize);
    const tick = () => {
      if (run !== active) return;
      analyser.getFloatFrequencyData(bins);
      analyser.getFloatTimeDomainData(waveform);
      let energy = 0;
      for (const sample of waveform) energy += sample * sample;
      const db = 10 * Math.log10(energy / waveform.length);
      byId('level').textContent = Number.isFinite(db) ? `${Math.round(db)} dBFS` : '—';
      drawSpectrum(values(), bins, active.context.sampleRate);
      active.timer = setTimeout(tick, spectrumPeriod);
    };
    tick();
  }

  async function start() {
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) {
      status.textContent = 'Audio input requires HTTPS or localhost and a browser with microphone access.';
      return;
    }
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) {
      status.textContent = 'This browser does not support Web Audio.';
      return;
    }
    const token = ++request;
    const selected = input.value;
    const active = {};
    run = active;
    onStart();
    button.textContent = 'Stop receiver';
    input.disabled = true;
    status.textContent = 'Waiting for audio input…';
    try {
      active.context = new AudioContext({ latencyHint: 'interactive' });
      if (!active.context.audioWorklet) throw new Error('This browser does not support real-time audio decoding.');
      await active.context.resume();
      if (token !== request) return;
      const stream = await devices.getUserMedia({
        audio: {
          ...(selected ? { deviceId: { exact: selected } } : {}),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 1 },
        },
      });
      if (token !== request) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      active.stream = stream;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (run === active) stop('Audio input disconnected.');
        });
      }
      const context = active.context;
      await context.audioWorklet.addModule(new URL('./receive-worklet.js', import.meta.url));
      if (token !== request) return;
      const decoder = new AudioWorkletNode(context, 'cw-receive', { channelCount: 1, channelCountMode: 'explicit' });
      active.decoder = decoder;
      decoder.port.onmessage = ({ data }) => {
        if (run !== active) return;
        if (data.wordBreak && output.value) output.value += ' ';
        output.value += data.character;
        output.scrollTop = output.scrollHeight;
        last.textContent = `${data.symbols} → ${data.character}`;
      };
      decoder.addEventListener('processorerror', () => {
        if (run === active) stop('Audio decoding stopped. Restart the receiver.');
      });
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(analyser).connect(decoder).connect(mute).connect(context.destination);
      renderSettings();
      status.textContent = 'Listening for CW.';
      showSignal(active, analyser);
      void devices.enumerateDevices().then(list => {
        if (run === active) refreshInputs(list, selected);
      }).catch(() => {});
    } catch (error) {
      if (token === request) stop(error.name === 'NotAllowedError' ? 'Audio input permission was denied.' : error.message);
    }
  }

  for (const [, field] of settings) field.addEventListener('input', renderSettings);
  button.addEventListener('click', () => {
    if (run) stop();
    else void start();
  });
  byId('clear').addEventListener('click', () => {
    output.value = '';
    last.textContent = '';
    run?.decoder?.port.postMessage({ reset: true });
  });
  if (navigator.mediaDevices?.enumerateDevices) {
    void navigator.mediaDevices.enumerateDevices().then(list => {
      if (!run) refreshInputs(list, input.value);
    }).catch(() => {});
  }
  renderSettings();

  return { stop: () => { if (run) stop(); }, show: () => { if (!run) drawSpectrum(values()); } };
}
