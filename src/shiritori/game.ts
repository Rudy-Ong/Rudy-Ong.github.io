/** Shiritori rules, with no DOM, so they can be tested on their own. */

import { firstKana, handOn, normalise } from './kana';

export interface Entry {
  /** Written form, e.g. 美食. */
  w: string;
  /** Reading in hiragana, e.g. びしょく. */
  r: string;
  /** English meaning, when the flashcard deck has one. */
  m?: string;
}

export interface Move {
  by: 'bot' | 'you';
  reading: string;
  written?: string;
  meaning?: string;
}

export type Outcome =
  | { kind: 'continue'; you: Move; bot: Move }
  | { kind: 'you-win'; you: Move }
  | { kind: 'you-lose'; you: Move; reason: string }
  | { kind: 'invalid'; reason: string };

export const START_WORD = 'しりとり';

export class Shiritori {
  readonly moves: Move[] = [];
  private used = new Set<string>();
  private byFirst = new Map<string, Entry[]>();
  private byReading = new Map<string, Entry>();
  over = false;

  constructor(dictionary: Entry[], private random: () => number = Math.random) {
    for (const e of dictionary) {
      this.byReading.set(e.r, e);
      if (e.r.endsWith('ん')) continue; // the bot never plays a word that loses
      const k = firstKana(e.r);
      const list = this.byFirst.get(k) ?? [];
      list.push(e);
      this.byFirst.set(k, list);
    }
    this.play('bot', START_WORD);
  }

  /** Words the player chained that kept the game going (a losing ん word doesn't count). */
  get score(): number {
    const yours = this.moves.filter((m) => m.by === 'you').length;
    const last = this.moves[this.moves.length - 1];
    return last?.by === 'you' && last.reading && handOn(last.reading) === 'ん' ? yours - 1 : yours;
  }

  get needed(): string {
    return handOn(this.moves[this.moves.length - 1]!.reading);
  }

  private play(by: Move['by'], reading: string): Move {
    const e = this.byReading.get(reading);
    const move: Move = { by, reading, written: e?.w, meaning: e?.m };
    this.moves.push(move);
    this.used.add(reading);
    return move;
  }

  /** Has this reading been played in this game? */
  played(reading: string): boolean {
    return this.used.has(reading);
  }

  /** Is this reading one the bot knows? Unknown words are still accepted. */
  knows(reading: string): boolean {
    return this.byReading.has(reading);
  }

  answer(input: string): Outcome {
    if (this.over) return { kind: 'invalid', reason: 'The game is over. Start a new one.' };
    const reading = normalise(input);
    if (!reading) return { kind: 'invalid', reason: 'Type the word in hiragana, katakana or romaji.' };
    if (reading.length < 2) return { kind: 'invalid', reason: 'Words need at least two kana.' };
    const need = this.needed;
    if (firstKana(reading) !== need) {
      return { kind: 'invalid', reason: `${reading} doesn't start with ${need}.` };
    }
    if (this.used.has(reading)) return { kind: 'invalid', reason: `${reading} has already been played.` };

    const you = this.play('you', reading);
    if (handOn(reading) === 'ん') {
      this.over = true;
      return { kind: 'you-lose', you, reason: `${reading} ends in ん, and no Japanese word starts with ん.` };
    }

    const options = (this.byFirst.get(handOn(reading)) ?? []).filter((e) => !this.used.has(e.r));
    if (options.length === 0) {
      this.over = true;
      return { kind: 'you-win', you };
    }
    const pick = options[Math.floor(this.random() * options.length)]!;
    const bot = this.play('bot', pick.r);
    return { kind: 'continue', you, bot };
  }
}
