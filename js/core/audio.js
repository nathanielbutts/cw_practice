import { fadeGain, interferenceStations } from './conditions.js';

export const defaultAudio = Object.freeze({ frequency: 600, volume: 0.7 });

const envelopeSeconds = 0.004;
const scheduleAheadSeconds = 0.05;
const volumeTimeConstant = 0.01;

export function useMediaAudio() {
  const session = globalThis.navigator?.audioSession;
  if (!session) return undefined;
  const previous = session.type;
  try {
    session.type = 'playback';
  } catch {
    return undefined;
  }
  return () => {
    if (session.type === 'playback') session.type = previous;
  };
}

function validateVolume(volume) {
  if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
    throw new RangeError('Volume must be between zero and one.');
  }
}

export function scheduleMorse(context, destination, timeline, start, {
  frequency = defaultAudio.frequency,
  volume = defaultAudio.volume,
} = {}) {
  if (!Number.isFinite(frequency) || frequency <= 0 || frequency >= context.sampleRate / 2) {
    throw new RangeError('Tone frequency must be positive and below half the sample rate.');
  }
  validateVolume(volume);

  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const output = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  envelope.gain.value = 0;
  output.gain.value = volume;

  for (const tone of timeline.tones) {
    const onset = start + tone.start;
    const end = onset + tone.duration;
    const ramp = Math.min(envelopeSeconds, tone.duration / 2);
    envelope.gain.setValueAtTime(0, onset);
    envelope.gain.linearRampToValueAtTime(1, onset + ramp);
    envelope.gain.setValueAtTime(1, end - ramp);
    envelope.gain.linearRampToValueAtTime(0, end);
  }

  oscillator.connect(envelope).connect(output).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + timeline.duration);

  oscillator.addEventListener('ended', () => {
    oscillator.disconnect();
    envelope.disconnect();
    output.disconnect();
  }, { once: true });

  return { oscillator, output };
}

function scheduleNoise(context, destination, start, duration, level) {
  const count = context.sampleRate;
  const audio = context.createBuffer(1, count, context.sampleRate);
  const samples = audio.getChannelData(0);
  for (let index = 0; index < count; index++) samples[index] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = audio;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2600;
  const gain = context.createGain();
  const end = start + duration;
  const ramp = Math.min(0.015, duration / 2);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + ramp);
  gain.gain.setValueAtTime(level, end - ramp);
  gain.gain.linearRampToValueAtTime(0, end);
  source.connect(filter).connect(gain).connect(destination);
  source.start(start);
  source.stop(end);
  source.addEventListener('ended', () => {
    source.disconnect();
    filter.disconnect();
    gain.disconnect();
  }, { once: true });
  return source;
}

function schedulePracticeAudio(context, timeline, start, frequency, volume, conditions) {
  const effects = conditions?.noise || conditions?.qrm || conditions?.qsb || conditions?.pileup;
  if (!effects) {
    return { ...scheduleMorse(context, context.destination, timeline, start, { frequency, volume }), extraSources: [] };
  }
  const output = context.createGain();
  output.gain.value = volume;
  output.connect(context.destination);
  const station = scheduleMorse(context, output, timeline, start, { frequency, volume: 0.55 });
  if (conditions.qsb) {
    const phaseSeconds = 2.4 * Math.random();
    station.output.gain.setValueAtTime(0.55 * fadeGain(phaseSeconds), start);
    for (let elapsed = 0.06; elapsed < timeline.duration; elapsed += 0.06) {
      station.output.gain.linearRampToValueAtTime(0.55 * fadeGain(elapsed + phaseSeconds), start + elapsed);
    }
  }
  const extraSources = interferenceStations(timeline.duration, conditions).map(interferer =>
    scheduleMorse(context, output, interferer.timeline, start + interferer.delay, {
      frequency: frequency + interferer.offset,
      volume: interferer.level,
    }).oscillator);
  if (conditions.noise) {
    extraSources.push(scheduleNoise(context, output, start, timeline.duration, conditions.noise * 0.045));
  }
  station.oscillator.addEventListener('ended', () => output.disconnect(), { once: true });
  return { oscillator: station.oscillator, output, extraSources };
}

export class MorsePlayer {
  #context;
  #active;
  #request = 0;
  #volume = defaultAudio.volume;

  async play(timeline, { frequency, volume = this.#volume, delaySeconds = 0, onScheduled, conditions } = {}, onEnded = () => {}) {
    validateVolume(volume);
    this.stop();
    if (!timeline.tones.length) return false;
    this.#volume = volume;
    const request = this.#request;

    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) throw new Error('This browser does not support Web Audio.');
    this.#context ??= new AudioContext();
    const context = this.#context;
    if (context.state !== 'running') await context.resume();
    if (request !== this.#request) return false;

    const start = context.currentTime + Math.max(delaySeconds, scheduleAheadSeconds);
    const active = schedulePracticeAudio(context, timeline, start, frequency ?? defaultAudio.frequency, this.#volume, conditions);
    this.#active = active;
    active.oscillator.addEventListener('ended', () => {
      if (this.#active !== active) return;
      this.#active = undefined;
      onEnded();
    }, { once: true });
    onScheduled?.(() => start - context.currentTime);
    return true;
  }

  setVolume(volume) {
    validateVolume(volume);
    this.#volume = volume;
    if (this.#active) {
      const time = this.#context.currentTime;
      this.#active.output.gain.setTargetAtTime(volume, time, volumeTimeConstant);
    }
  }

  stop() {
    this.#request += 1;
    const active = this.#active;
    if (!active) return;
    this.#active = undefined;
    const time = this.#context.currentTime;
    // Let the master gain fall briefly before stopping to avoid a cut-off click.
    active.output.gain.setTargetAtTime(0, time, 0.001);
    active.oscillator.stop(time + envelopeSeconds);
    for (const source of active.extraSources) source.stop(time + envelopeSeconds);
  }
}

/** One oscillator for immediate straight-key audio and timed paddle elements. */
export class Sidetone {
  #context;
  #oscillator;
  #gate;
  #recordingModule;

  async unlock() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) throw new Error('This browser does not support Web Audio.');
    this.#context ??= new AudioContext();
    if (this.#context.state !== 'running') await this.#context.resume();
  }

  start() {
    const context = this.#context;
    this.#oscillator = context.createOscillator();
    this.#gate = context.createGain();
    this.#gate.gain.value = 0;
    this.#oscillator.connect(this.#gate).connect(context.destination);
    this.#oscillator.start();
  }

  sound({ frequency, volume }, duration) {
    const at = this.#context.currentTime;
    const gain = this.#gate.gain;
    this.#oscillator.frequency.setValueAtTime(frequency, at);
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(volume, at, 0.001);
    if (duration !== undefined) gain.setTargetAtTime(0, at + duration, 0.001);
  }

  async recordingTap() {
    const context = this.#context;
    const gate = this.#gate;
    if (!context.audioWorklet) throw new Error('Sidetone recording requires Web Audio worklets over HTTPS or localhost.');
    this.#recordingModule ??= context.audioWorklet.addModule(new URL('../keyer-recording-worklet.js', import.meta.url))
      .catch(error => {
        this.#recordingModule = undefined;
        throw error;
      });
    await this.#recordingModule;
    if (gate !== this.#gate) return undefined;
    const node = new AudioWorkletNode(context, 'cw-keyer-recording', {
      channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
    });
    gate.connect(node).connect(context.destination);
    return {
      node,
      sampleRate: context.sampleRate,
      disconnect() {
        node.port.close();
        node.disconnect();
        // The oscillator's ended handler can have disconnected the entire gate.
        try { gate.disconnect(node); } catch (error) {
          if (error.name !== 'InvalidAccessError') throw error;
        }
      },
    };
  }

  silence() {
    if (!this.#gate) return;
    const at = this.#context.currentTime;
    this.#gate.gain.cancelScheduledValues(at);
    this.#gate.gain.setTargetAtTime(0, at, 0.001);
  }

  stop() {
    if (!this.#oscillator) return;
    this.silence();
    const oscillator = this.#oscillator;
    const gate = this.#gate;
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gate.disconnect();
    }, { once: true });
    const endTime = this.#context.currentTime + envelopeSeconds;
    oscillator.stop(endTime);
    this.#oscillator = undefined;
    this.#gate = undefined;
    return endTime;
  }
}
