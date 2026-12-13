/**
 * Spoken answers for shiritori, using the browser's own Web Speech API in
 * Japanese. In Chrome and Edge the audio is sent to the browser maker's
 * speech service (Google or Microsoft); Safari may use Apple's. Nothing is
 * sent to this site. Where the API is missing (Firefox), the keyboard is used.
 */

import { firstKana, normalise } from './kana';
import type { Entry } from './game';

/** The kana readings a heard phrase could stand for, best guess first. */
export function readingsFor(heard: string[], dictionary: Entry[]): string[] {
  const byWritten = new Map<string, string[]>();
  for (const e of dictionary) {
    const list = byWritten.get(e.w) ?? [];
    list.push(e.r);
    byWritten.set(e.w, list);
  }
  const out: string[] = [];
  for (const raw of heard) {
    const text = raw.trim().replace(/[\s。、．.,!！?？「」]/g, '');
    if (!text) continue;
    // Kana (or katakana) the recogniser wrote out as kana.
    const kana = /[a-zA-Z]/.test(text) ? null : normalise(text);
    if (kana) out.push(kana);
    // Kanji: look the written form up in the word list.
    for (const r of byWritten.get(text) ?? []) out.push(r);
  }
  return [...new Set(out)];
}

/** Of the possible readings, the one that fits the chain, else the first. */
export function pickReading(readings: string[], needed: string, used: (r: string) => boolean): string | null {
  return readings.find((r) => firstKana(r) === needed && !used(r)) ?? readings[0] ?? null;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && ctor() !== undefined;
}

export interface Listening {
  stop(): void;
}

/**
 * Listen for one word. The browser asks for the mic the first time this runs,
 * so call it only from a button press. Calls done() exactly once.
 */
export function listenOnce(done: (heard: string[], error?: string) => void): Listening {
  const Ctor = ctor();
  if (!Ctor) {
    done([], 'not-supported');
    return { stop() {} };
  }
  const rec = new Ctor();
  rec.lang = 'ja-JP';
  rec.interimResults = false;
  rec.maxAlternatives = 5;
  let finished = false;
  const finish = (heard: string[], error?: string): void => {
    if (finished) return;
    finished = true;
    done(heard, error);
  };
  rec.onresult = (e) => {
    const first = e.results[0];
    const heard: string[] = [];
    if (first) for (let i = 0; i < first.length; i++) heard.push(first[i]!.transcript);
    finish(heard);
  };
  rec.onerror = (e) => finish([], e.error);
  rec.onend = () => finish([], 'no-speech');
  rec.start();
  return { stop: () => rec.abort() };
}
