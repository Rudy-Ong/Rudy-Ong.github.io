/** The shiritori game inside the flashcard card. Loads its word list on first use. */

import { Shiritori, type Entry, type Move } from './game';

export function mountShiritori(root: HTMLElement): void {
  root.innerHTML = `
    <ol class="sh-chain" aria-live="polite" aria-label="Words played"></ol>
    <form class="sh-form">
      <label class="sh-need">Next word starts with <span class="sh-kana"></span></label>
      <div class="sh-row">
        <input class="sh-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
          lang="ja" placeholder="e.g. りんご or ringo" aria-label="Your word" />
        <button class="btn btn-primary" type="submit">Play</button>
        <button class="btn sh-new" type="button">New game</button>
      </div>
      <p class="sh-msg" role="status"></p>
    </form>`;

  const chain = root.querySelector<HTMLOListElement>('.sh-chain')!;
  const form = root.querySelector<HTMLFormElement>('.sh-form')!;
  const input = root.querySelector<HTMLInputElement>('.sh-input')!;
  const need = root.querySelector<HTMLElement>('.sh-kana')!;
  const msg = root.querySelector<HTMLElement>('.sh-msg')!;
  const newBtn = root.querySelector<HTMLButtonElement>('.sh-new')!;

  let words: Entry[] | null = null;
  let game: Shiritori | null = null;

  const say = (text: string, tone: '' | 'good' | 'bad' = ''): void => {
    msg.textContent = text;
    msg.dataset.tone = tone;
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

  const start = async (): Promise<void> => {
    if (!words) {
      say('Loading the word list…');
      const res = await fetch('/shiritori/words.json');
      words = (await res.json()) as Entry[];
    }
    game = new Shiritori(words);
    chain.replaceChildren();
    game.moves.forEach(add);
    need.textContent = game.needed;
    input.disabled = false;
    input.value = '';
    say(`I know ${words.length.toLocaleString()} nouns. Answer in hiragana, katakana or romaji.`);
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!game) return;
    const result = game.answer(input.value);
    if (result.kind === 'invalid') {
      say(result.reason, 'bad');
      return;
    }
    add(result.you);
    input.value = '';
    if (result.kind === 'you-lose') {
      input.disabled = true;
      say(`${result.reason} You lose. Try a new game.`, 'bad');
      return;
    }
    if (result.kind === 'you-win') {
      input.disabled = true;
      say(`I have no word left that starts with ${game.needed}. You win!`, 'good');
      return;
    }
    add(result.bot);
    need.textContent = game.needed;
    const note = game.knows(result.you.reading) ? '' : ` (${result.you.reading} isn't in my list, but I'll take it.)`;
    say(`Your turn: ${game.needed}…${note}`);
    input.focus();
  });

  newBtn.addEventListener('click', () => void start());

  // Fetch the list only when the card comes near the screen.
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      void start();
    }
  }, { rootMargin: '200px' });
  io.observe(root);
}
