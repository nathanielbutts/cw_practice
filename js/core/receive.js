import { LiveDecoder } from './decoder.js';

export const receiveDefaults = Object.freeze({ frequency: 600, bandwidth: 120, threshold: -42, wpm: 20 });
const blockSeconds = 0.006;

export class ReceiveDecoder {
  constructor(sampleRate, onCharacter) {
    this.sampleRate = sampleRate;
    this.blockSize = Math.max(1, Math.round(sampleRate * blockSeconds));
    this.clock = {
      now: () => this.time,
      set: (callback, delay) => {
        this.pending = { callback, at: this.time + delay };
        return callback;
      },
      clear: callback => {
        if (this.pending?.callback === callback) this.pending = undefined;
      },
    };
    this.decoder = new LiveDecoder({ clock: this.clock, onCharacter });
    this.configure(receiveDefaults);
  }

  configure({ frequency, bandwidth, threshold, wpm }) {
    const phase = 2 * Math.PI * frequency / this.sampleRate;
    const alpha = Math.sin(phase) * bandwidth / (2 * frequency);
    // Constant-peak band-pass filter, with Q set by the center and bandwidth.
    this.b0 = alpha / (1 + alpha);
    this.a1 = -2 * Math.cos(phase) / (1 + alpha);
    this.a2 = (1 - alpha) / (1 + alpha);
    this.thresholdPower = 10 ** (threshold / 10);
    this.dit = 1200 / wpm;
    this.reset();
  }

  reset() {
    this.count = 0;
    this.time = 0;
    this.rawPower = this.filteredPower = 0;
    this.z1 = this.z2 = 0;
    this.down = false;
    this.candidate = undefined;
    this.started = 0;
    this.decoder.configure(this.dit);
  }

  process(samples) {
    for (const sample of samples) {
      const filtered = this.b0 * sample + this.z1;
      this.z1 = this.z2 - this.a1 * filtered;
      this.z2 = -this.b0 * sample - this.a2 * filtered;
      this.rawPower += sample * sample;
      this.filteredPower += filtered * filtered;
      this.count++;
      if (this.count === this.blockSize) this.inspectBlock();
    }
  }

  inspectBlock() {
    this.time += 1000 * this.blockSize / this.sampleRate;
    // Require in-band energy relative to the raw input as well as an absolute level.
    // Hysteresis and two consecutive blocks suppress short broadband spikes.
    const floor = this.down ? this.thresholdPower * 0.45 : this.thresholdPower;
    const ratio = this.down ? 0.13 : 0.24;
    const tone = this.filteredPower >= floor * this.blockSize && this.filteredPower >= ratio * this.rawPower;
    if (tone === this.down) this.candidate = undefined;
    else if (this.candidate === undefined) this.candidate = this.time;
    else {
      this.down = tone;
      if (tone) {
        this.started = this.candidate;
        this.decoder.begin(this.started);
      } else {
        const duration = this.candidate - this.started;
        const element = duration < 0.48 * this.dit || duration > 5 * this.dit ? '' : duration < 2 * this.dit ? '.' : '-';
        this.decoder.finish(element, this.candidate);
      }
      this.candidate = undefined;
    }
    if (this.pending?.at <= (this.candidate ?? this.time)) {
      const { callback } = this.pending;
      this.pending = undefined;
      callback();
    }
    this.count = 0;
    this.rawPower = this.filteredPower = 0;
  }
}
