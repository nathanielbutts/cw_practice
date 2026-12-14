import { ReceiveDecoder } from './core/receive.js';

class CwReceiveProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.decoder = new ReceiveDecoder(sampleRate, (character, symbols, wordBreak) => {
      this.port.postMessage({ character, symbols, wordBreak });
    });
    this.port.onmessage = ({ data }) => {
      if (data.settings) this.decoder.configure(data.settings);
      else if (data.reset) this.decoder.reset();
    };
  }

  process(inputs) {
    // The capture graph has a silent output. Only decoded characters leave this processor.
    const channel = inputs[0]?.[0];
    if (channel) this.decoder.process(channel);
    return true;
  }
}

registerProcessor('cw-receive', CwReceiveProcessor);
