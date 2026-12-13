const opposite = { '.': '-', '-': '.' };

export const browserClock = {
  now: () => performance.now(),
  set: (callback, delay) => setTimeout(callback, delay),
  clear: timer => clearTimeout(timer),
};

/** Paddle state machine. All clock values and element lengths are milliseconds. */
export class PaddleKeyer {
  #clock;
  #onElement;
  #pressed = new Set();
  #queued;
  #last;
  #timer;
  #squeezed = false;

  constructor({ clock = browserClock, onElement }) {
    this.#clock = clock;
    this.#onElement = onElement;
  }

  configure(mode, dit) {
    this.reset();
    this.mode = mode;
    this.dit = dit;
  }

  press(element) {
    if (this.#pressed.has(element)) return;
    this.#pressed.add(element);
    if (this.#timer === undefined) {
      this.#send(element);
    } else if (this.mode === 'single' || this.#pressed.size === 1) {
      this.#queued = element;
    } else {
      this.#squeezed = true;
      this.#queued = undefined;
    }
  }

  release(element) {
    this.#pressed.delete(element);
    if (!this.#pressed.size && this.#squeezed) {
      if (this.mode === 'iambic-b') this.#queued = opposite[this.#last];
      this.#squeezed = false;
    }
  }

  reset() {
    this.#clock.clear(this.#timer);
    this.#timer = undefined;
    this.#pressed.clear();
    this.#queued = undefined;
    this.#squeezed = false;
    this.#last = undefined;
  }

  #send(element) {
    const start = this.#clock.now();
    const duration = this.dit * (element === '.' ? 1 : 3);
    this.#last = element;
    this.#squeezed = this.mode !== 'single' && this.#pressed.size === 2;
    this.#timer = this.#clock.set(() => this.#advance(), duration + this.dit);
    this.#onElement(element, start, duration);
  }

  #advance() {
    this.#timer = undefined;
    let next = this.#queued;
    this.#queued = undefined;
    if (!next) {
      if (this.mode !== 'single' && this.#pressed.size === 2) next = opposite[this.#last];
      else next = [...this.#pressed].at(-1);
    }
    if (next) this.#send(next);
  }
}

export function classifyClosure(milliseconds, dit) {
  if (milliseconds < dit / 4) return '';
  return milliseconds < 2 * dit ? '.' : '-';
}

export function calibrateWpm(dits) {
  if (!dits.length || dits.some(dit => !Number.isFinite(dit) || dit <= 0)) {
    throw new RangeError('Calibration requires positive dit durations.');
  }
  const sorted = [...dits].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.min(60, Math.max(5, Math.round(1200 / median)));
}
