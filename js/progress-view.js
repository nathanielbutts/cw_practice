import { decodeProgress, encodeProgress, mergeProgress, practiceModes, recognitionWeights, summarizeProgress } from './core/progress.js';

const storageKey = 'cw-practice.progress.v1';
const pageSize = 20;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const seconds = milliseconds => milliseconds === null ? '—' : `${(milliseconds / 1000).toFixed(2)} s`;
const percent = value => value === null ? '—' : `${Math.floor(value)}%`;
const control = name => document.getElementById(`progress-${name}`);

export function mountProgress() {
  const status = control('data-status');
  const file = control('file');
  let attempts = [];
  let visibleRows = pageSize;

  function read() {
    return decodeProgress(localStorage.getItem(storageKey) ?? encodeProgress([]));
  }

  try {
    attempts = mergeProgress([], read());
  } catch {
    status.textContent = 'Saved history could not be read in this browser.';
  }

  function save(incoming) {
    try {
      attempts = mergeProgress(attempts, read());
    } catch {
      // Keep this session's attempts available even if storage is inaccessible.
    }
    const before = attempts.length;
    attempts = mergeProgress(attempts, incoming);
    try {
      localStorage.setItem(storageKey, encodeProgress(attempts));
      return { added: attempts.length - before, saved: true };
    } catch {
      status.textContent = 'History is available for export, but this browser could not save it.';
      return { added: attempts.length - before, saved: false };
    }
  }

  function row(values) {
    const tr = document.createElement('tr');
    for (const value of values) {
      const cell = tr.insertCell();
      if (typeof value === 'string') cell.textContent = value;
      else cell.append(value);
    }
    return tr;
  }

  function render() {
    const { accuracy, responseMs, characters } = summarizeProgress(attempts);
    control('count').textContent = String(attempts.length);
    control('accuracy').textContent = percent(accuracy);
    control('response').textContent = seconds(responseMs);
    control('history-empty').hidden = attempts.length > 0;
    control('history').hidden = attempts.length === 0;
    control('more').hidden = attempts.length <= visibleRows;
    control('export').disabled = attempts.length === 0;
    control('history-rows').replaceChildren(...attempts.slice(0, visibleRows).map(attempt => {
      const date = document.createElement('time');
      date.dateTime = new Date(attempt.at).toISOString();
      date.textContent = dateFormat.format(attempt.at);
      const label = attempt.mode === 'qso' ? `QSO · ${attempt.sending ? 'Reply' : 'Receive'}` : practiceModes[attempt.mode];
      const accuracy = 100 * (attempt.length - attempt.errors) / attempt.length;
      return row([date, label, percent(accuracy), seconds(attempt.responseMs)]);
    }));
    control('characters-empty').hidden = characters.length > 0;
    control('characters').hidden = characters.length === 0;
    control('character-rows').replaceChildren(...characters.map(entry =>
      row([entry.character, String(entry.misses), String(entry.seen)])));
  }

  control('more').addEventListener('click', () => {
    visibleRows += pageSize;
    render();
  });
  control('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([encodeProgress(attempts)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cw-trainer-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  control('import').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const chosen = file.files[0];
    file.value = '';
    if (!chosen) return;
    try {
      const imported = decodeProgress(await chosen.text());
      const { added, saved } = save(imported);
      if (saved) status.textContent = `Imported ${added} new ${added === 1 ? 'attempt' : 'attempts'}.`;
      render();
    } catch {
      status.textContent = 'Could not import this file. Choose a valid CW Trainer progress export.';
    }
  });
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    try {
      attempts = mergeProgress(attempts, read());
      if (!document.getElementById('view-progress').hidden) render();
    } catch {
      status.textContent = 'History from another tab could not be read.';
    }
  });
  render();

  return {
    render,
    record(entry) {
      const id = globalThis.crypto.randomUUID?.() ?? [...globalThis.crypto.getRandomValues(new Uint32Array(4))].join('-');
      save([{ ...entry, id, at: Date.now() }]);
    },
    practiceWeights: () => recognitionWeights(attempts),
  };
}
