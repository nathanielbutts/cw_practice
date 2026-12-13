import {
  kochOrder, kochPass, lessonCharacters, qsoExchange, receivePrompt, scoreCopy, sendingPrompt,
} from './core/practice.js';

const descriptions = {
  koch: 'Copy groups from the lesson’s character set. Score 90% to add the next character.',
  recognize: 'Listen to one character and type what you heard.',
  groups: 'Copy random groups from the selected character set.',
  words: 'Copy a round of common words.',
  callsigns: 'Copy generated amateur radio callsigns.',
  qso: 'Copy each incoming transmission, then send a guided reply.',
  send: 'Send the displayed target using the keyer, then check the decoded text.',
  custom: 'Play your own text and copy it back. Use a passage you have not memorized.',
};

const control = name => document.getElementById(`practice-${name}`);

export function mountPractice({ getPreferences, savePreferences, play, stop, setKeyer, clearSending, getSending }) {
  const mode = control('mode');
  const lesson = control('lesson');
  const alphabet = control('alphabet');
  const count = control('count');
  const size = control('size');
  const operator = control('operator');
  const custom = control('custom');
  const replay = control('play');
  const stopButton = control('stop');
  const answer = control('answer');
  const continuousButton = control('continuous');
  const next = control('next');
  let round;
  let result;
  let exchange;
  let turn = 0;
  let phase = 'receive';
  let continuous = false;

  for (let number = 1; number < kochOrder.length; number++) {
    const name = number === 1 ? '1 · K and M' : `${number} · Add ${kochOrder[number]}`;
    lesson.add(new Option(name, String(number)));
  }

  const stored = getPreferences();
  for (const field of [mode, lesson, alphabet]) {
    const value = stored[field.id];
    if ([...field.options].some(option => option.value === value)) field.value = value;
  }
  for (const field of [count, size]) {
    const value = stored[field.id];
    if (Number.isInteger(value) && value >= Number(field.min) && value <= Number(field.max)) {
      field.valueAsNumber = value;
    }
  }
  if (typeof stored[operator.id] === 'string') operator.value = stored[operator.id];

  function save() {
    savePreferences({
      [mode.id]: mode.value,
      [lesson.id]: lesson.value,
      [alphabet.id]: alphabet.value,
      [count.id]: count.valueAsNumber,
      [size.id]: size.valueAsNumber,
      [operator.id]: operator.value,
    });
  }

  function renderOptions() {
    const exercise = mode.value;
    control('lesson-field').hidden = exercise !== 'koch';
    control('alphabet-field').hidden = !['recognize', 'groups', 'send'].includes(exercise);
    control('count-field').hidden = !['koch', 'groups', 'words', 'callsigns', 'send'].includes(exercise);
    control('size-field').hidden = !['koch', 'groups', 'send'].includes(exercise);
    control('operator-field').hidden = exercise !== 'qso';
    control('custom-field').hidden = exercise !== 'custom';
    control('count-label').textContent = { words: 'Words per round', callsigns: 'Callsigns per round' }[exercise] || 'Groups per round';
    control('characters').textContent = [...lessonCharacters(Number(lesson.value))].join('  ');
    control('start').textContent = exercise === 'qso' ? 'Start QSO' : 'Start round';
    continuousButton.hidden = exercise !== 'recognize';
    continuousButton.textContent = continuous ? 'End continuous' : 'Continuous';
  }

  function renderRound() {
    const sending = Boolean(round?.sending);
    const replying = sending && Boolean(exchange);
    const receive = Boolean(round) && !sending;
    const title = exchange ? `QSO ${turn + 1} of ${exchange.length} · ${replying ? 'Reply' : 'Receive'}`
      : sending ? 'Sending target' : 'Copy by ear';
    control('round-title').textContent = title;
    control('instructions').textContent = replying ? 'Send the reply with the keyer or type it in the reply field.'
      : continuous ? 'Type one character and press Enter or Submit answer. The next character plays after each submission.'
        : descriptions[mode.value];
    control('target').hidden = !sending;
    control('target').textContent = sending ? round.text : '';
    control('player').hidden = !round;
    replay.textContent = sending ? 'Listen to target' : 'Replay prompt';
    control('copy').hidden = !receive && !replying;
    control('copy').querySelector('label').textContent = replying ? 'Typed reply (optional)' : 'Your copy';
    answer.maxLength = continuous ? 1 : 600;
    answer.rows = continuous ? 1 : 3;
    answer.enterKeyHint = continuous ? 'go' : 'enter';
    control('grade').hidden = !round;
    control('check').textContent = replying ? 'Check reply' : sending ? 'Check sending'
      : continuous ? 'Submit answer' : 'Check copy';
    control('reveal').hidden = sending;
    control('reveal').textContent = continuous ? 'Skip character' : 'Reveal answer';
    control('feedback').hidden = !result;
    control('result').textContent = result?.message || '';
    control('correct').hidden = !result?.showAnswer;
    control('correct').textContent = result?.showAnswer ? result.expected : '';
    next.hidden = !result?.next;
    next.textContent = result?.next || 'Continue';
    setKeyer(sending);
  }

  function setRound(text, sending = false, feedback) {
    stop();
    answer.value = '';
    control('status').textContent = '';
    control('error').textContent = '';
    round = { text, sending };
    result = feedback;
    renderRound();
    if (sending) clearSending();
  }

  function playPrompt() {
    if (round) void play(round.text);
  }

  function reset() {
    stop();
    round = undefined;
    result = undefined;
    exchange = undefined;
    turn = 0;
    phase = 'receive';
    continuous = false;
    control('error').textContent = '';
    renderOptions();
    renderRound();
  }

  function continueRecognition(feedback) {
    setRound(receivePrompt('recognize', { alphabet: alphabet.value }), false, feedback);
    answer.focus({ preventScroll: Boolean(feedback) });
    playPrompt();
  }

  function start() {
    if ([count, size].some(input => !input.parentElement.hidden && !input.reportValidity())) return;
    const options = {
      lesson: Number(lesson.value), alphabet: alphabet.value, count: count.valueAsNumber,
      size: size.valueAsNumber, custom: custom.value,
    };
    try {
      continuous = false;
      renderOptions();
      if (mode.value === 'qso') {
        const newExchange = qsoExchange(operator.value);
        exchange = newExchange;
        turn = 0;
        phase = 'receive';
        setRound(exchange[turn].heard);
      } else if (mode.value === 'send') {
        setRound(sendingPrompt(options), true);
      } else {
        setRound(receivePrompt(mode.value, options));
      }
      save();
      if (!round.sending) playPrompt();
    } catch (error) {
      control('error').textContent = error.message;
    }
  }

  function check(reveal = false) {
    if (!round) return;
    const typed = answer.value.trim();
    const copy = round.sending ? typed || getSending() : typed;
    if (!reveal && !copy.trim()) {
      const message = round.sending ? 'Send the target before checking.' : 'Enter what you heard, or reveal the answer.';
      result = { message };
      renderRound();
      if (continuous) answer.focus({ preventScroll: true });
      return;
    }
    if (continuous) {
      const verdict = reveal ? 'Skipped.' : copy.toUpperCase() === round.text ? 'Correct.' : 'Incorrect.';
      continueRecognition({ message: `${verdict} That was ${round.text}.` });
      return;
    }
    stop();
    if (reveal) {
      round.revealed = true;
      result = { message: 'Answer revealed.', showAnswer: true };
    } else {
      const { errors, accuracy } = scoreCopy(round.text, copy);
      result = {
        message: `${Math.floor(accuracy)}% accuracy · ${errors} character ${errors === 1 ? 'error' : 'errors'}.`,
        showAnswer: !round.sending,
      };
      if (mode.value === 'koch' && !round.revealed && accuracy >= kochPass) round.kochPassed = true;
      if (result.showAnswer) round.revealed = true;
    }
    if (round.kochPassed && lesson.selectedIndex < lesson.options.length - 1) {
      result.next = 'Next lesson';
    }
    if (exchange) {
      if (phase === 'receive') result.next = 'Prepare reply';
      else if (turn + 1 < exchange.length) result.next = 'Next transmission';
      else result.message += ' QSO complete.';
    }
    result.expected = round.text;
    renderRound();
  }

  function advance() {
    if (exchange) {
      if (phase === 'receive') {
        phase = 'reply';
        setRound(exchange[turn].reply, true);
      } else {
        phase = 'receive';
        turn += 1;
        setRound(exchange[turn].heard);
        playPrompt();
      }
    } else {
      lesson.selectedIndex += 1;
      renderOptions();
      start();
    }
  }

  for (const field of [mode, lesson, alphabet]) field.addEventListener('change', () => {
    save();
    reset();
  });
  control('start').addEventListener('click', start);
  continuousButton.addEventListener('click', () => {
    if (continuous) {
      reset();
      return;
    }
    continuous = true;
    save();
    renderOptions();
    continueRecognition();
  });
  answer.addEventListener('keydown', event => {
    if (!continuous || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) check();
  });
  replay.addEventListener('click', () => {
    if (continuous) answer.focus({ preventScroll: true });
    playPrompt();
  });
  stopButton.addEventListener('click', stop);
  control('check').addEventListener('click', () => check());
  control('reveal').addEventListener('click', () => check(true));
  next.addEventListener('click', advance);
  renderOptions();
  renderRound();

  return {
    setPlayback(message, active) {
      control('status').textContent = message;
      replay.disabled = active;
      stopButton.disabled = !active;
    },
  };
}
