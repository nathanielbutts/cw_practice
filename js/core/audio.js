export const defaultAudio = Object.freeze({ frequency: 600, volume: 0.7 });

const envelopeSeconds = 0.004;
const scheduleAheadSeconds = 0.05;
const volumeTimeConstant = 0.01;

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

export class MorsePlayer {
  #context;
  #active;
  #request = 0;
  #volume = defaultAudio.volume;

  async play(timeline, { frequency, volume = this.#volume } = {}, onEnded = () => {}) {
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

    const start = context.currentTime + scheduleAheadSeconds;
    const active = scheduleMorse(context, context.destination, timeline, start, {
      frequency,
      volume: this.#volume,
    });
    this.#active = active;
    active.oscillator.addEventListener('ended', () => {
      if (this.#active !== active) return;
      this.#active = undefined;
      onEnded();
    }, { once: true });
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
  }
}
