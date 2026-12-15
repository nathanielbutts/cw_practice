import {
  analyzeCopy, kochOrder, kochPass, kochRoundFormat, lessonCharacters, qsoExchange, receivePrompt, sendingPrompt,
} from './core/practice.js';

const descriptions = {
  koch: 'Copy groups from the lesson’s character set. Score 90% to add the next character.',
  recognize: 'Listen to one character and type what you heard.',
  head: 'Hold the whole group in your head. Enter it after the last character finishes.',
  groups: 'Copy random groups from the selected character set.',
  words: 'Copy a round of common words.',
  callsigns: 'Copy generated amateur radio callsigns.',
  qso: 'Copy each incoming transmission, then send a guided reply.',
  send: 'Send the displayed target using the keyer, then check the decoded text.',
  custom: 'Play your own text and copy it back. Use a passage you have not memorized.',
};

const control = name => document.getElementById(`practice-${name}`);
const initialCountdown = 3;

export function mountPractice({
  getPreferences, savePreferences, play, stop, setKeyer, clearSending, getSending, recordAttempt, getRecognitionWeights,
}) {
  const mode = control('mode');
  const lesson = control('lesson');
  const kochFormat = control('koch-format');
  const kochHint = control('koch-format-hint');
  const alphabet = control('alphabet');
  const kochAlphabet = alphabet.querySelector('option[value="koch"]');
  const adaptive = control('adaptive');
  const noise = control('noise');
  const conditions = ['qrm', 'qsb', 'pileup'].map(name => [name, control(name)]);
  const count = control('count');
  const size = control('size');
  const headSize = control('head-size');
  const operator = control('operator');
  const custom = control('custom');
  const replay = control('play');
  const stopButton = control('stop');
  const answer = control('answer');
  const countdown = control('countdown');
  const continuousButton = control('continuous');
  const next = control('next');
  const checkButton = control('check');
  const revealButton = control('reveal');
  let round;
  let result;
  let exchange;
  let turn = 0;
  let phase = 'receive';
  let session;
  let preparing = false;

  for (let number = 1; number < kochOrder.length; number++) {
    const name = number === 1 ? '1 · K and M' : `${number} · Add ${kochOrder[number]}`;
    lesson.add(new Option(name, String(number)));
  }

  const stored = getPreferences();
  for (const field of [mode, lesson, kochFormat]) {
    const value = stored[field.id];
    if ([...field.options].some(option => option.value === value)) field.value = value;
  }
  for (const field of [count, size, headSize]) {
    const value = stored[field.id];
    if (Number.isInteger(value) && value >= Number(field.min) && value <= Number(field.max)) {
      field.valueAsNumber = value;
    }
  }
  if (typeof stored[operator.id] === 'string') operator.value = stored[operator.id];
  const kochChoices = { send: stored['practice-send-koch'] === true, head: stored['practice-head-koch'] === true };
  let regularAlphabet = ['mixed', 'letters', 'digits'].includes(stored[alphabet.id]) ? stored[alphabet.id] : 'mixed';
  adaptive.checked = stored[adaptive.id] === true;
  noise.value = ['0', '1', '2', '3'].includes(stored[noise.id]) ? stored[noise.id] : '0';
  for (const [, field] of conditions) field.checked = stored[field.id] === true;

  function save() {
    savePreferences({
      [mode.id]: mode.value,
      [lesson.id]: lesson.value,
      'practice-send-koch': kochChoices.send,
      'practice-head-koch': kochChoices.head,
      [kochFormat.id]: kochFormat.value,
      [alphabet.id]: regularAlphabet,
      [adaptive.id]: adaptive.checked,
      [noise.id]: noise.value,
      ...Object.fromEntries(conditions.map(([, field]) => [field.id, field.checked])),
      [count.id]: count.valueAsNumber,
      [size.id]: size.valueAsNumber,
      [headSize.id]: headSize.valueAsNumber,
      [operator.id]: operator.value,
    });
  }

  function usesKochLesson() {
    return mode.value === 'koch' || kochChoices[mode.value] === true;
  }

  function guidedFormat() {
    if (mode.value !== 'head' && usesKochLesson() && kochFormat.value === 'lesson') {
      return kochRoundFormat(Number(lesson.value));
    }
    return null;
  }

  function renderOptions() {
    const exercise = mode.value;
    const koch = usesKochLesson();
    const guided = guidedFormat();
    const canChooseKoch = Object.hasOwn(kochChoices, exercise);
    kochAlphabet.hidden = !canChooseKoch;
    kochAlphabet.disabled = !canChooseKoch;
    alphabet.value = kochChoices[exercise] ? 'koch' : regularAlphabet;
    control('lesson-field').hidden = !koch;
    control('koch-format-field').hidden = !koch || exercise === 'head';
    kochHint.hidden = !guided;
    kochHint.textContent = guided
      ? session ? `Continuous ${exercise === 'send' ? 'shows' : 'plays'} one group of ${guided.size} characters at a time.`
        : `This lesson uses ${guided.count} groups of ${guided.size} characters.`
      : '';
    control('alphabet-field').hidden = !['recognize', 'groups', 'send', 'head'].includes(exercise);
    control('adaptive-field').hidden = exercise !== 'recognize';
    control('count-field').hidden = Boolean(session || guided) || !['koch', 'groups', 'words', 'callsigns', 'send'].includes(exercise);
    control('size-field').hidden = Boolean(guided) || !['koch', 'groups', 'send'].includes(exercise);
    control('head-size-field').hidden = exercise !== 'head';
    control('operator-field').hidden = exercise !== 'qso';
    control('custom-field').hidden = exercise !== 'custom';
    control('count-label').textContent = { words: 'Words per round', callsigns: 'Callsigns per round' }[exercise] || 'Groups per round';
    control('characters').textContent = [...lessonCharacters(Number(lesson.value))].join('  ');
    control('start').textContent = exercise === 'qso' ? 'Start QSO' : 'Start round';
    control('start').disabled = Boolean(session);
    for (const input of [size, headSize, operator, custom]) input.disabled = Boolean(session);
    continuousButton.textContent = session ? 'End continuous' : 'Continuous';
  }

  function waitingForHeadCopy() {
    return mode.value === 'head' && !Number.isFinite(round?.heardAt);
  }

  function updateAnswerControls() {
    answer.disabled = waitingForHeadCopy();
    checkButton.disabled = preparing || answer.disabled;
    revealButton.disabled = preparing;
  }

  function renderRound() {
    const sending = Boolean(round?.sending);
    const replying = sending && Boolean(exchange);
    const receive = Boolean(round) && !sending;
    const singleCharacter = Boolean(session) && mode.value === 'recognize';
    const title = exchange ? `QSO ${turn + 1} of ${exchange.length} · ${replying ? 'Reply' : 'Receive'}`
      : sending ? 'Sending target' : mode.value === 'head' ? 'Head copy' : 'Copy by ear';
    control('round-title').textContent = title;
    let instructions = replying ? 'Send the reply with the keyer or type it in the reply field.' : descriptions[mode.value];
    if (session && mode.value === 'koch') instructions = 'Copy one group at a time from the selected lesson.';
    if (session && !sending) instructions += ' Press Enter or Submit answer to advance.';
    control('instructions').textContent = instructions;
    control('target').hidden = !sending;
    control('target').textContent = sending ? round.text : '';
    control('player').hidden = !round;
    replay.textContent = sending ? 'Listen to target' : 'Replay prompt';
    control('copy').hidden = !receive && !replying;
    control('copy').querySelector('label').textContent = replying ? 'Typed reply (optional)' : 'Your copy';
    answer.maxLength = singleCharacter ? 1 : 600;
    answer.rows = singleCharacter ? 1 : 3;
    answer.enterKeyHint = session ? 'go' : 'enter';
    control('grade').hidden = !round;
    control('check').textContent = replying ? 'Check reply' : sending ? 'Check sending'
      : session ? 'Submit answer' : 'Check copy';
    control('reveal').hidden = sending && !session;
    const skipLabel = replying ? 'Skip reply' : sending ? 'Skip target' : singleCharacter ? 'Skip character' : 'Skip prompt';
    control('reveal').textContent = session ? skipLabel : 'Reveal answer';
    control('feedback').hidden = !result;
    control('result').textContent = result?.message || '';
    control('correct').hidden = !result?.showAnswer;
    control('correct').textContent = result?.showAnswer ? result.expected : '';
    next.hidden = !result?.next;
    next.textContent = result?.next || 'Continue';
    updateAnswerControls();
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

  function playPrompt(delaySeconds = 0) {
    if (!round) return;
    round.heardAt = null;
    if (mode.value === 'head') answer.value = '';
    const effects = round.sending ? undefined : {
      noise: Number(noise.value),
      ...Object.fromEntries(conditions.map(([name, field]) => [name, field.checked])),
    };
    void play(round.text, delaySeconds, effects);
  }

  function reset() {
    stop();
    round = undefined;
    result = undefined;
    exchange = undefined;
    turn = 0;
    phase = 'receive';
    session = undefined;
    control('error').textContent = '';
    renderOptions();
    renderRound();
  }

  function present(text, sending, feedback, delaySeconds) {
    setRound(text, sending, feedback);
    if (!sending) {
      if (session || guidedFormat()) answer.focus({ preventScroll: true });
      playPrompt(delaySeconds);
    }
  }

  function listeningPrompt(options) {
    const recognitionWeights = mode.value === 'recognize' && adaptive.checked ? getRecognitionWeights() : undefined;
    return receivePrompt(mode.value, { ...options, recognitionWeights });
  }

  function continueDrill(feedback, delaySeconds) {
    if (session.words?.length === 0) {
      reset();
      result = { ...feedback, message: `${feedback.message} End of text.` };
      renderRound();
      continuousButton.focus({ preventScroll: true });
      return;
    }
    const sending = mode.value === 'send';
    const text = sending ? sendingPrompt(session.options)
      : session.words?.shift() ?? listeningPrompt(session.options);
    present(text, sending, feedback, delaySeconds);
  }

  function start(continuous = false) {
    const guided = guidedFormat();
    const checkSize = !guided && ['koch', 'groups', 'send'].includes(mode.value);
    const checkCount = !guided && !continuous && ['koch', 'groups', 'words', 'callsigns', 'send'].includes(mode.value);
    const invalid = (mode.value === 'head' && !headSize.reportValidity()) || (checkSize && !size.reportValidity()) ||
      (checkCount && !count.reportValidity());
    if (invalid) return;
    const options = {
      lesson: Number(lesson.value), alphabet: regularAlphabet, count: continuous ? 1 : (guided?.count ?? count.valueAsNumber),
      size: mode.value === 'head' ? headSize.valueAsNumber : (guided?.size ?? size.valueAsNumber), custom: custom.value,
      kochLesson: kochChoices[mode.value] ? Number(lesson.value) : undefined,
    };
    try {
      const exercise = mode.value;
      const newExchange = exercise === 'qso' ? qsoExchange(operator.value) : undefined;
      const passage = continuous && exercise === 'custom' ? receivePrompt(exercise, options) : undefined;
      session = continuous ? { options, words: passage?.split(' '), operator: operator.value } : undefined;
      exchange = newExchange;
      turn = 0;
      phase = 'receive';
      renderOptions();
      if (exchange) {
        present(exchange[0].heard, false, undefined, initialCountdown);
      } else if (session) {
        continueDrill(undefined, initialCountdown);
      } else {
        const sending = exercise === 'send';
        present(sending ? sendingPrompt(options) : listeningPrompt(options), sending, undefined, initialCountdown);
      }
      save();
    } catch (error) {
      control('error').textContent = error.message;
    }
  }

  function continuousFeedback(score, skipped) {
    if (mode.value === 'recognize') {
      const verdict = skipped ? 'Skipped.' : score.errors === 0 ? 'Correct.' : 'Incorrect.';
      return { message: `${verdict} That was ${round.text}.` };
    }
    const message = skipped ? 'Skipped. Previous prompt:' : `${gradeMessage(score)} Previous prompt:`;
    return { message, showAnswer: true, expected: round.text };
  }

  function gradeMessage({ errors, accuracy }) {
    return `${Math.floor(accuracy)}% accuracy · ${errors} character ${errors === 1 ? 'error' : 'errors'}.`;
  }

  function check(reveal = false) {
    if (!round || preparing || (!reveal && waitingForHeadCopy())) return;
    const typed = answer.value.trim();
    const copy = round.sending && !reveal ? typed || getSending() : typed;
    if (!reveal && !copy.trim()) {
      const message = round.sending ? 'Send the target before checking.'
        : session ? 'Enter what you heard, or skip this prompt.' : 'Enter what you heard, or reveal the answer.';
      result = { message };
      renderRound();
      if (session && !control('copy').hidden) answer.focus({ preventScroll: true });
      return;
    }
    const score = reveal ? null : analyzeCopy(round.text, copy);
    if (score && !round.recorded && !round.revealed) {
      const responseMs = round.sending || !Number.isFinite(round.heardAt)
        ? null : Math.max(0, Math.round(performance.now() - round.heardAt));
      const { errors, length, characters } = score;
      recordAttempt({ mode: mode.value, sending: round.sending, errors, length, characters, responseMs });
      round.recorded = true;
    }
    if (session) {
      const feedback = continuousFeedback(score, reveal);
      if (exchange) advanceExchange(feedback);
      else continueDrill(feedback);
      return;
    }
    stop();
    if (reveal) {
      round.revealed = true;
      result = { message: 'Answer revealed.', showAnswer: true };
    } else {
      result = { message: gradeMessage(score), showAnswer: !round.sending };
      if (mode.value === 'koch' && !round.revealed && score.accuracy >= kochPass) round.kochPassed = true;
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

  function advanceExchange(feedback) {
    if (phase === 'receive') {
      phase = 'reply';
      present(exchange[turn].reply, true, feedback);
      return;
    }
    phase = 'receive';
    turn += 1;
    if (turn === exchange.length && session) {
      exchange = qsoExchange(session.operator);
      turn = 0;
      feedback.message = `QSO complete. ${feedback.message}`;
    }
    present(exchange[turn].heard, false, feedback);
  }

  function advance() {
    if (exchange) advanceExchange();
    else {
      lesson.selectedIndex += 1;
      renderOptions();
      start();
    }
  }

  for (const field of [mode, lesson, kochFormat, alphabet, adaptive]) field.addEventListener('change', () => {
    if (field === alphabet) {
      if (Object.hasOwn(kochChoices, mode.value)) kochChoices[mode.value] = alphabet.value === 'koch';
      if (alphabet.value !== 'koch') regularAlphabet = alphabet.value;
    }
    save();
    reset();
  });
  noise.addEventListener('change', save);
  for (const [, field] of conditions) field.addEventListener('change', save);
  control('start').addEventListener('click', () => start());
  continuousButton.addEventListener('click', () => {
    if (session) reset();
    else start(true);
  });
  answer.addEventListener('keydown', event => {
    if (!session || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) check();
  });
  replay.addEventListener('click', () => {
    if (session && !control('copy').hidden) answer.focus({ preventScroll: true });
    playPrompt();
  });
  stopButton.addEventListener('click', stop);
  checkButton.addEventListener('click', () => check());
  revealButton.addEventListener('click', () => check(true));
  next.addEventListener('click', advance);
  renderOptions();
  renderRound();

  return {
    setPlayback(message, active, countingDown = false, completedAt = null) {
      if (round && !round.sending && completedAt !== null) round.heardAt = completedAt;
      preparing = countingDown;
      countdown.hidden = !countingDown;
      countdown.textContent = countingDown ? message : '';
      control('status').textContent = message;
      replay.disabled = active;
      stopButton.disabled = !active;
      updateAnswerControls();
    },
  };
}
