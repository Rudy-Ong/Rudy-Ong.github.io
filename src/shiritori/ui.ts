/**
 * The shiritori game inside the flashcard card. Three states: idle (a start
 * button), playing, and ended (a result panel with the score). Leaving the
 * result panel, either way, drops the whole game, so nothing carries over.
 */

import { Shiritori, type Entry, type Move } from './game';
import { listenOnce, pickReading, readingsFor, speechSupported, type Listening } from './speech';
import { createWhisper, whisperUsable, type SpeechModel } from './whisper';
import { recordWord, type Recording } from './record';

/** Speech engines, swappable for tests. */
export interface SpeechDeps {
  /** In-browser Whisper, or null where it can't run. Tried first. */
  whisper: SpeechModel | null;
  record: () => Promise<Recording>;
  /** The browser's own speech service (fallback). */
  browserOk: boolean;
  listen: typeof listenOnce;
  /** A transcription slower than this moves later words to the fallback. */
  slowMs: number;
}

const defaultDeps = (): SpeechDeps => ({
  whisper: whisperUsable() ? createWhisper() : null,
  record: () => recordWord(),
  browserOk: speechSupported(),
  listen: listenOnce,
  slowMs: 10000,
});

export function mountShiritori(root: HTMLElement, deps: SpeechDeps = defaultDeps()): void {
  root.innerHTML = `
    <div class="sh-idle">
      <button class="btn btn-primary sh-start" type="button">Start shiritori</button>
    </div>
    <div class="sh-play" hidden>
      <div class="sh-top"><span class="sh-score" aria-live="polite">Score: 0</span></div>
      <ol class="sh-chain" aria-label="Words played"></ol>
      <form class="sh-form">
        <label class="sh-need">Next word starts with <span class="sh-kana"></span></label>
        <div class="sh-row sh-voice">
          <button class="btn btn-primary sh-mic" type="button" aria-pressed="false">🎤 Say your word</button>
          <span class="sh-heard" aria-live="polite"></span>
        </div>
        <p class="sh-engine"></p>
        <p class="sh-fallback">Or type it:</p>
        <div class="sh-row">
          <input class="sh-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
            lang="ja" placeholder="e.g. りす or risu" aria-label="Your word" />
          <button class="btn btn-primary" type="submit">Play</button>
        </div>
        <p class="sh-msg" role="status"></p>
      </form>
    </div>
    <div class="sh-end" role="dialog" aria-labelledby="sh-end-title" hidden>
      <h4 class="sh-end-title" id="sh-end-title"></h4>
      <p class="sh-end-detail"></p>
      <p class="sh-end-score"></p>
      <p class="sh-end-ask">Play once more?</p>
      <div class="sh-row">
        <button class="btn btn-primary sh-again" type="button">Play again</button>
        <button class="btn sh-stop" type="button">No, thanks</button>
      </div>
    </div>`;

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const idle = q('.sh-idle');
  const play = q('.sh-play');
  const end = q('.sh-end');
  const chain = q<HTMLOListElement>('.sh-chain');
  const form = q<HTMLFormElement>('.sh-form');
  const input = q<HTMLInputElement>('.sh-input');
  const need = q('.sh-kana');
  const msg = q('.sh-msg');
  const score = q('.sh-score');
  const mic = q<HTMLButtonElement>('.sh-mic');
  const heard = q('.sh-heard');
  const voice = q('.sh-voice');
  const fallback = q('.sh-fallback');
  const engineNote = q('.sh-engine');
  let engine: 'whisper' | 'browser' | 'none' = deps.whisper ? 'whisper' : deps.browserOk ? 'browser' : 'none';
  const showEngine = (): void => {
    voice.hidden = engineNote.hidden = engine === 'none';
    engineNote.textContent = engine === 'whisper'
      ? 'Speech runs on your device with a small Whisper model. Your voice never leaves the page; the first tap downloads the model.'
      : 'Speech uses your browser\'s speech service, which may send your voice to Google, Microsoft or Apple.';
    fallback.textContent = engine === 'none' ? 'Speaking isn\'t available in this browser. Type your word:' : 'Or type it:';
  };
  showEngine();
  let listening: Listening | null = null;
  let recording: Recording | null = null;
  let busy = false;

  let words: Entry[] | null = null;
  let game: Shiritori | null = null;

  const say = (text: string, tone: '' | 'bad' = ''): void => {
    msg.textContent = text;
    msg.dataset.tone = tone;
  };

  const show = (state: 'idle' | 'play' | 'end'): void => {
    idle.hidden = state !== 'idle';
    play.hidden = state !== 'play';
    end.hidden = state !== 'end';
  };

  const add = (m: Move): void => {
    const li = document.createElement('li');
    li.className = `sh-move sh-${m.by}`;
    const who = m.by === 'bot' ? 'Bot' : 'You';
    const written = m.written && m.written !== m.reading ? ` <span class="sh-written">${m.written}</span>` : '';
    const meaning = m.meaning ? ` <span class="sh-meaning">${m.meaning}</span>` : '';
    li.innerHTML = `<span class="sh-who">${who}</span> <span class="sh-reading" lang="ja">${m.reading}</span>${written}${meaning}`;
    chain.appendChild(li);
    chain.scrollTop = chain.scrollHeight;
  };

  /** Back to the zero state: no game, no chain, no score, no used words. */
  const stopListening = (): void => {
    listening?.stop();
    listening = null;
    recording?.stop();
    recording = null;
    busy = false;
    mic.disabled = false;
    mic.textContent = '🎤 Say your word';
    mic.setAttribute('aria-pressed', 'false');
  };

  const reset = (): void => {
    stopListening();
    game = null;
    heard.textContent = '';
    chain.replaceChildren();
    input.value = '';
    need.textContent = '';
    score.textContent = 'Score: 0';
    say('');
  };

  const start = async (): Promise<void> => {
    reset();
    if (!words) {
      const res = await fetch('/shiritori/words.json');
      words = (await res.json()) as Entry[];
    }
    game = new Shiritori(words);
    game.moves.forEach(add);
    need.textContent = game.needed;
    say(`I know ${words.length.toLocaleString()} nouns. Answer in hiragana, katakana or romaji.`);
    show('play');
    input.focus();
  };

  const finish = (won: boolean, detail: string): void => {
    const n = game?.score ?? 0;
    q('.sh-end-title').textContent = won ? 'Congratulations, you win! 🎉' : 'Game over';
    q('.sh-end-detail').textContent = detail;
    q('.sh-end-score').textContent = `Your score: ${n} ${n === 1 ? 'word' : 'words'}`;
    show('end');
    q<HTMLButtonElement>('.sh-again').focus();
  };

  /** Play one word, typed or heard. */
  const playWord = (text: string): void => {
    if (!game) return;
    const result = game.answer(text);
    if (result.kind === 'invalid') {
      say(result.reason, 'bad');
      return;
    }
    add(result.you);
    input.value = '';
    if (result.kind === 'you-lose') {
      finish(false, result.reason);
      return;
    }
    if (result.kind === 'you-win') {
      finish(true, `I have no word left that starts with ${game.needed}.`);
      return;
    }
    add(result.bot);
    need.textContent = game.needed;
    score.textContent = `Score: ${game.score}`;
    const note = game.knows(result.you.reading) ? '' : ` (${result.you.reading} isn't in my list, but I'll take it.)`;
    say(`Your turn: ${game.needed}…${note}`);
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    heard.textContent = '';
    playWord(input.value);
  });

  /** Turn what was heard into a move. */
  const useHeard = (phrases: string[]): void => {
    if (!game || !words) return;
    const g = game;
    const reading = pickReading(readingsFor(phrases, words), g.needed, (r) => g.played(r));
    const said = (phrases[0] ?? '').trim();
    if (!reading) {
      heard.textContent = said ? `Heard: ${said}` : '';
      say(said ? `I couldn't read ${said} as a word I know. Try again, or type it.` : 'I didn\'t hear a word. Tap the mic and try again.', 'bad');
      return;
    }
    heard.textContent = said && said !== reading ? `Heard: ${said} → ${reading}` : `Heard: ${reading}`;
    playWord(reading);
  };

  const setMic = (on: boolean, label = '■ Listening… tap to stop'): void => {
    mic.textContent = on ? label : '🎤 Say your word';
    mic.setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  /** Drop to the next engine down, and say why. */
  const fallBack = (why: string): void => {
    engine = deps.browserOk ? 'browser' : 'none';
    showEngine();
    say(engine === 'browser' ? `${why} I'll use the browser's speech service instead.` : `${why} Type your word instead.`, 'bad');
  };

  const browserTurn = (): void => {
    setMic(true);
    heard.textContent = '';
    say('Say one Japanese word.');
    listening = deps.listen((phrases, error) => {
      stopListening();
      if (!game) return;
      if (error) {
        say(
          error === 'not-allowed' || error === 'service-not-allowed'
            ? 'The mic is blocked for this page. Allow it in the browser, or type your word.'
            : error === 'no-speech' || error === 'aborted'
              ? 'I didn\'t hear a word. Tap the mic and try again.'
              : 'Speech input isn\'t working right now. Type your word instead.',
          'bad',
        );
        return;
      }
      useHeard(phrases);
    });
  };

  const whisperTurn = async (model: SpeechModel): Promise<void> => {
    const thisGame = game;
    busy = true;
    heard.textContent = '';
    try {
      mic.disabled = true;
      await model.load((f) => {
        mic.textContent = `Loading speech model… ${Math.round(f * 100)}%`;
      });
    } catch {
      stopListening();
      fallBack('I couldn\'t load the speech model on this device.');
      if (engine === 'browser') browserTurn();
      return;
    }
    mic.disabled = false;
    if (game !== thisGame) return stopListening();
    try {
      recording = await deps.record();
    } catch {
      stopListening();
      say('The mic is blocked for this page. Allow it in the browser, or type your word.', 'bad');
      return;
    }
    setMic(true);
    say('Say one Japanese word.');
    let audio: Float32Array;
    try {
      audio = await recording.done;
    } catch {
      stopListening();
      say('I couldn\'t record that. Tap the mic and try again.', 'bad');
      return;
    }
    recording = null;
    if (game !== thisGame) return stopListening();
    let peak = 0;
    for (const v of audio) peak = Math.max(peak, Math.abs(v));
    if (peak < 0.01) {
      stopListening();
      say('I didn\'t hear a word. Tap the mic and try again.', 'bad');
      return;
    }
    setMic(true, 'Recognizing…');
    mic.disabled = true;
    const t0 = performance.now();
    let text: string;
    try {
      text = await model.transcribe(audio);
    } catch {
      stopListening();
      setMic(false);
      fallBack('The speech model stopped working.');
      return;
    }
    const slow = performance.now() - t0 > deps.slowMs;
    stopListening();
    setMic(false);
    if (game !== thisGame) return;
    useHeard([text]);
    if (slow && deps.browserOk && game && !game.over) {
      engine = 'browser';
      showEngine();
      say(`${msg.textContent ?? ''} The speech model is slow on this device, so from your next word I'll use the browser's speech service.`);
    }
  };

  mic.addEventListener('click', () => {
    if (listening || recording) {
      if (recording) recording.stop();
      else { stopListening(); setMic(false); }
      return;
    }
    if (busy || !game || !words) return;
    if (engine === 'whisper' && deps.whisper) void whisperTurn(deps.whisper);
    else if (engine === 'browser') browserTurn();
  });

  q('.sh-start').addEventListener('click', () => void start());
  q('.sh-again').addEventListener('click', () => void start());
  q('.sh-stop').addEventListener('click', () => {
    reset();
    show('idle');
  });
}
