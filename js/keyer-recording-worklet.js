const chunkFrames = 16384;

class KeyerRecordingProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(chunkFrames);
    this.used = 0;
    this.end = Infinity;
    this.finished = false;
    this.port.onmessage = ({ data: { endFrame } }) => {
      this.end = endFrame;
      if (this.cursor >= this.end) this.finish();
    };
  }

  sendChunk() {
    if (!this.used) return;
    const samples = this.buffer.subarray(0, this.used);
    this.port.postMessage({ samples }, [samples.buffer]);
    this.buffer = new Float32Array(chunkFrames);
    this.used = 0;
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.sendChunk();
    this.port.postMessage({ frames: Math.max(0, this.end - this.firstFrame) });
  }

  process(inputs, outputs) {
    if (this.finished) return false;
    // Leave the processor's output silent. The gate already feeds the speakers.
    if (this.firstFrame === undefined) {
      this.firstFrame = currentFrame;
      this.port.postMessage({ ready: true });
    }
    const input = inputs[0]?.[0];
    const frames = Math.max(0, Math.min(outputs[0][0].length, this.end - currentFrame));
    for (let start = 0; start < frames;) {
      const count = Math.min(frames - start, chunkFrames - this.used);
      if (input) this.buffer.set(input.subarray(start, start + count), this.used);
      this.used += count;
      start += count;
      if (this.used === chunkFrames) this.sendChunk();
    }
    this.cursor = currentFrame + frames;
    if (this.cursor >= this.end) this.finish();
    return !this.finished;
  }
}

registerProcessor('cw-keyer-recording', KeyerRecordingProcessor);
