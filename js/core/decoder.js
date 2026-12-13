import { browserClock } from './keyer.js';
import { decodeMorse } from './morse.js';

export class LiveDecoder {
  #clock;
  #onCharacter;
  #timer;
  #symbols = '';
  #lastEnd;
  #wordBreak = false;

  constructor({ clock = browserClock, onCharacter }) {
    this.#clock = clock;
    this.#onCharacter = onCharacter;
  }

  configure(dit) {
    this.reset();
    this.dit = dit;
  }

  begin(at) {
    this.#clock.clear(this.#timer);
    if (this.#lastEnd === undefined) return;
    const gap = at - this.#lastEnd;
    if (gap >= 2 * this.dit) this.#flush();
    if (!this.#symbols) this.#wordBreak = gap >= 5 * this.dit;
  }

  finish(element, at) {
    if (element) {
      this.#symbols += element;
      this.#lastEnd = at;
    }
    if (!this.#symbols) return;
    const deadline = this.#lastEnd + 2 * this.dit;
    this.#timer = this.#clock.set(() => this.#flush(), Math.max(0, deadline - this.#clock.now()));
  }

  flushCompleted() {
    if (this.#lastEnd !== undefined && this.#lastEnd <= this.#clock.now()) this.#flush();
  }

  reset() {
    this.#clock.clear(this.#timer);
    this.#symbols = '';
    this.#lastEnd = undefined;
    this.#wordBreak = false;
  }

  #flush() {
    if (!this.#symbols) return;
    let character;
    try {
      character = decodeMorse(this.#symbols);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      character = '�';
    }
    this.#onCharacter(character, this.#symbols, this.#wordBreak);
    this.#symbols = '';
  }
}
