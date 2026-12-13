import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
const words = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let fails = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  got ' + JSON.stringify(got))); if (!ok) fails++; };
const tick = () => new Promise((r) => setTimeout(r, 20));

const dom = new JSDOM('<div id="a"></div><div id="b"></div><div id="c"></div><div id="d"></div><div id="e"></div><div id="f"></div><div id="g"></div>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
let dict = words;
globalThis.fetch = async () => ({ json: async () => dict });

// A stand-in for the browser's speech recogniser.
let next = { heard: [] }; let started = 0; let lastLang = '';
class FakeRec {
  start() { started++; lastLang = this.lang; const n = next; setTimeout(() => {
    if (n.error) this.onerror?.({ error: n.error }); else this.onresult?.({ results: [n.heard.map((t) => ({ transcript: t }))] });
    this.onend?.(); }, 5); }
  abort() { this.onend?.(); }
}
dom.window.webkitSpeechRecognition = FakeRec;

const { mountShiritori } = await import('./.build/ui.mjs');
const ui = (id, deps) => {
  const root = document.getElementById(id); mountShiritori(root, deps);
  const q = (s) => root.querySelector(s);
  return {
    q,
    chain: () => [...root.querySelectorAll('.sh-reading')].map((e) => e.textContent),
    type: (v) => { q('.sh-input').value = v; q('.sh-form').dispatchEvent(new dom.window.Event('submit', { cancelable: true })); },
    speak: async (heard, error) => { next = { heard, error }; q('.sh-mic').click(); await tick(); },
    state: () => ['.sh-idle', '.sh-play', '.sh-end'].filter((s) => !q(s).hidden).join(),
  };
};
// A word that starts with `need` and leaves the bot a reply, so the game goes on.
const starts = (k, used) => words.filter((e) => e.r[0] === k && !e.r.endsWith('ん') && !used.includes(e.r));
const fits = (need, used) => starts(need, used).find((e) => /[あ-ゔ]$/.test(e.r) && !/[ぁぃぅぇぉゃゅょゎっ]$/.test(e.r)
  && starts(e.r.at(-1), [...used, e.r]).length > 3)?.r;
Math.random = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

// --- A: speak, type, lose, play again ---
const A = ui('a');
check('starts idle, no mic request yet', A.state() === '.sh-idle' && started === 0);
A.q('.sh-start').click(); await tick();
check('start shows the game at score 0', A.state() === '.sh-play' && A.q('.sh-score').textContent === 'Score: 0' && A.chain().join() === 'しりとり');
check('mic shown where speech is supported', !A.q('.sh-voice').hidden && A.q('.sh-fallback').textContent === 'Or type it:');
await A.speak(['旅行']);
check('spoken 旅行 is played as りょこう', A.chain()[1] === 'りょこう' && started === 1 && lastLang === 'ja-JP', A.chain());
check('heard text shown', A.q('.sh-heard').textContent === 'Heard: 旅行 → りょこう', A.q('.sh-heard').textContent);
check('score 1 after a spoken word', A.q('.sh-score').textContent === 'Score: 1');
const w2 = fits(A.q('.sh-kana').textContent, A.chain()); A.type(w2);
check('typed word still works (fallback)', A.chain().includes(w2) && A.q('.sh-score').textContent === 'Score: 2', A.chain());
await A.speak(['顰蹙']);
check('unknown kanji asks to try again, no move', A.q('.sh-msg').textContent.includes("couldn't read") && A.q('.sh-score').textContent === 'Score: 2');
await A.speak([], 'not-allowed');
check('blocked mic explained', A.q('.sh-msg').textContent.includes('mic is blocked'));
await A.speak([], 'no-speech');
check('silence explained', A.q('.sh-msg').textContent.includes("didn't hear"));
await A.speak([A.q('.sh-kana').textContent + 'ん']);
check('spoken word ending in ん ends the game', A.state() === '.sh-end' && A.q('.sh-end-title').textContent === 'Game over');
check('end page shows the score', A.q('.sh-end-score').textContent === 'Your score: 2 words', A.q('.sh-end-score').textContent);
check('end page asks to play again', A.q('.sh-end-ask').textContent === 'Play once more?');
A.q('.sh-again').click(); await tick();
check('play again: back to zero state', A.state() === '.sh-play' && A.chain().join() === 'しりとり' && A.q('.sh-score').textContent === 'Score: 0'
  && A.q('.sh-heard').textContent === '' && A.q('.sh-input').value === '' && A.q('.sh-kana').textContent === 'り', A.chain());
await A.speak(['旅行']);
check('play again: a word used last game is allowed again', A.chain()[1] === 'りょこう', A.chain());

// --- B: win, then "No, thanks" ---
dict = words.filter((e) => e.r[0] !== 'す');
const B = ui('b');
B.q('.sh-start').click(); await tick();
B.type('りす');
check('win shows congratulations', B.state() === '.sh-end' && B.q('.sh-end-title').textContent.startsWith('Congratulations'));
check('win score is 1 word', B.q('.sh-end-score').textContent === 'Your score: 1 word');
B.q('.sh-stop').click(); await tick();
check('no thanks: back to idle with nothing left over', B.state() === '.sh-idle' && B.chain().length === 0 && B.q('.sh-score').textContent === 'Score: 0' && B.q('.sh-msg').textContent === '');
B.q('.sh-start').click(); await tick();
check('starting again after no thanks is a fresh game', B.chain().join() === 'しりとり' && B.q('.sh-score').textContent === 'Score: 0');
B.type('りす');
check('りす accepted again in the fresh game', B.state() === '.sh-end');

// --- C: browser without speech (Firefox) ---
delete dom.window.webkitSpeechRecognition;
dict = words;
const C = ui('c');
C.q('.sh-start').click(); await tick();
check('no speech API: mic hidden, keyboard offered', C.q('.sh-voice').hidden && C.q('.sh-fallback').textContent.startsWith("Speaking isn't available"));
C.type('risu');
check('no speech API: typing plays', C.chain()[1] === 'りす');

// --- Whisper first (fakes stand in for the model and the mic) ---
const voiceAudio = () => Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(i / 5));
const fakeRecord = (audio = voiceAudio()) => async () => ({ stop() {}, done: Promise.resolve(audio) });
const fakeWhisper = ({ failLoad = false, text = '旅行', delay = 0 } = {}) => {
  const m = { loads: 0, heardAudio: null,
    async load(onProgress) { m.loads++; onProgress(0.5); if (failLoad) throw new Error('blocked'); onProgress(1); },
    async transcribe(a) { m.heardAudio = a; if (delay) await new Promise((r) => setTimeout(r, delay)); return typeof text === 'function' ? text() : text; } };
  return m;
};
const tick2 = () => new Promise((r) => setTimeout(r, 60));
dom.window.webkitSpeechRecognition = FakeRec;
const base = { browserOk: true, listen: (await import('./.build/speech.mjs')).listenOnce, slowMs: 10000 };

let wm = fakeWhisper();
const D = ui('d', { ...base, whisper: wm, record: fakeRecord() });
check('whisper: note says voice stays on the device', D.q('.sh-engine').textContent.includes('never leaves the page'));
D.q('.sh-start').click(); await tick();
check('whisper: nothing loaded before the mic is pressed', wm.loads === 0);
const startedBefore = started;
D.q('.sh-mic').click(); await tick2();
check('whisper: model loads on the first press', wm.loads === 1 && wm.heardAudio?.length === 16000);
check('whisper: heard 旅行 played as りょこう', D.chain()[1] === 'りょこう' && D.q('.sh-heard').textContent === 'Heard: 旅行 → りょこう', D.chain());
check('whisper: browser speech service not used', started === startedBefore);
D.q('.sh-mic').click(); await tick2();
check('whisper: second press listens again (wrong start reported)', D.q('.sh-msg').textContent.includes("doesn't start with") && D.q('.sh-mic').textContent.includes('Say your word'));

wm = fakeWhisper();
const D2 = ui('g', { ...base, whisper: wm, record: fakeRecord(new Float32Array(16000)) });
D2.q('.sh-start').click(); await tick();
D2.q('.sh-mic').click(); await tick2();
check('whisper: silence is not sent as a word', D2.chain().length === 1 && D2.q('.sh-msg').textContent.includes("didn't hear"));

next = { heard: ['旅行'] };
const E = ui('e', { ...base, whisper: fakeWhisper({ failLoad: true }), record: fakeRecord() });
E.q('.sh-start').click(); await tick();
E.q('.sh-mic').click(); await tick2();
check('load fails: falls back to the browser service for this word', E.chain()[1] === 'りょこう' && E.q('.sh-engine').textContent.includes('Google'), E.chain());

wm = fakeWhisper({ delay: 30 });
const F = ui('f', { ...base, whisper: wm, record: fakeRecord(), slowMs: 10 });
F.q('.sh-start').click(); await tick();
F.q('.sh-mic').click(); await tick2(); await tick2();
check('slow device: word still played, later words use the browser', F.chain()[1] === 'りょこう' && F.q('.sh-msg').textContent.includes('slow on this device') && F.q('.sh-engine').textContent.includes('Google'), F.q('.sh-msg').textContent);

const G = ui('c', { ...base, browserOk: false, whisper: fakeWhisper({ failLoad: true }), record: fakeRecord() });
G.q('.sh-start').click(); await tick();
G.q('.sh-mic').click(); await tick2();
check('no model and no browser service: back to typing', G.q('.sh-voice').hidden && G.q('.sh-msg').textContent.includes('Type your word'));

console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
