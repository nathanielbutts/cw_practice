const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** Write mono float PCM without quantizing the captured Web Audio samples. */
export function makeWave(chunks, sampleRate, frameLimit) {
  const frames = Math.min(frameLimit, chunks.reduce((total, chunk) => total + chunk.length, 0));
  const audioBytes = frames * 4;
  if (audioBytes > 0xffffffff - 48) throw new RangeError('This take is too large for a WAV file.');

  const header = new ArrayBuffer(56);
  const view = new DataView(header);
  function tag(offset, name) {
    for (let index = 0; index < name.length; index++) view.setUint8(offset + index, name.charCodeAt(index));
  }
  tag(0, 'RIFF');
  view.setUint32(4, 48 + audioBytes, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true); // IEEE float.
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 32, true);
  tag(36, 'fact');
  view.setUint32(40, 4, true);
  view.setUint32(44, frames, true);
  tag(48, 'data');
  view.setUint32(52, audioBytes, true);

  const parts = [header];
  let remaining = frames;
  let audible = false;
  for (const chunk of chunks) {
    if (!remaining) break;
    const count = Math.min(chunk.length, remaining);
    const samples = chunk.subarray(0, count);
    if (!audible) audible = samples.some(sample => sample !== 0);
    if (littleEndian) parts.push(new Uint8Array(samples.buffer, samples.byteOffset, count * 4));
    else {
      const bytes = new DataView(new ArrayBuffer(count * 4));
      samples.forEach((sample, index) => bytes.setFloat32(index * 4, sample, true));
      parts.push(bytes.buffer);
    }
    remaining -= count;
  }
  return { blob: new Blob(parts, { type: 'audio/wav' }), frames, audible };
}
