import { encodeMorse } from './morse.js';
import { buildTimeline } from './timing.js';

const stations = [
  { mode: 'qrm', text: 'CQ CQ DE W8RDX W8RDX K', offset: 140, delay: 0.15, wpm: 18, level: 0.12 },
  { mode: 'pileup', text: 'K7GRT K7GRT', offset: -57, delay: 0.06, wpm: 25, level: 0.10 },
  { mode: 'pileup', text: 'N3QWP N3QWP', offset: 46, delay: 0.11, wpm: 22, level: 0.09 },
];

export function interferenceStations(duration, conditions) {
  return stations.filter(station => conditions[station.mode] && duration > 0).map(station => {
    const source = buildTimeline(encodeMorse(station.text), { characterWpm: station.wpm });
    const delay = Math.min(station.delay, duration * 0.2);
    const available = duration - delay;
    const tones = [];
    for (let offset = 0; offset < available; offset += source.duration + 0.6) {
      for (const tone of source.tones) {
        const start = offset + tone.start;
        if (start >= available) break;
        tones.push({ start, duration: Math.min(tone.duration, available - start) });
      }
    }
    return { ...station, delay, timeline: { tones, duration: available } };
  });
}

export function fadeGain(seconds) {
  return 0.62 + 0.38 * Math.cos(2 * Math.PI * seconds / 2.4);
}
