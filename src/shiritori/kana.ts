/** Kana helpers for shiritori: normalise input and find the kana a word hands on. */

const SMALL_TO_LARGE: Record<string, string> = {
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ',
};

/** Katakana to hiragana; leaves ー and everything else alone. */
export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

// Longest keys first, so "sha" wins over "sh" + "a".
const ROMAJI: Record<string, string> = {
  kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ', gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ', shi: 'し', sya: 'しゃ', syu: 'しゅ', syo: 'しょ',
  ja: 'じゃ', ju: 'じゅ', jo: 'じょ', ji: 'じ', jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ',
  zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
  cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', chi: 'ち', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ',
  tsu: 'つ', dya: 'ぢゃ', dyu: 'ぢゅ', dyo: 'ぢょ',
  nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ', hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
  bya: 'びゃ', byu: 'びゅ', byo: 'びょ', pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
  mya: 'みゃ', myu: 'みゅ', myo: 'みょ', rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ', ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  sa: 'さ', si: 'し', su: 'す', se: 'せ', so: 'そ', za: 'ざ', zi: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  ta: 'た', ti: 'ち', tu: 'つ', te: 'て', to: 'と', da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の', ha: 'は', hi: 'ひ', hu: 'ふ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ', pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も', ya: 'や', yu: 'ゆ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ', wa: 'わ', wo: 'を',
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', '-': 'ー',
};
const KEYS = Object.keys(ROMAJI).sort((x, y) => y.length - x.length);

/** Hepburn or kunrei romaji to hiragana. Returns null if any letters are left over. */
export function romajiToHiragana(input: string): string | null {
  const s = input.toLowerCase().replace(/[āâ]/g, 'aa').replace(/[īî]/g, 'ii').replace(/[ūû]/g, 'uu')
    .replace(/[ēê]/g, 'ee').replace(/[ōô]/g, 'ou').replace(/'/g, "'");
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    const next = s[i + 1];
    if (c === 'n' && (next === undefined || next === "'" || next === 'n' || !/[aiueoy]/.test(next))) {
      out += 'ん';
      i += next === "'" || (next === 'n' && !/[aiueoy]/.test(s[i + 2] ?? '')) ? 2 : 1;
      continue;
    }
    if (next === c && /[bcdfghjkmprstwz]/.test(c)) {
      out += 'っ';
      i += 1;
      continue;
    }
    if (c === 't' && s.startsWith('tch', i)) {
      out += 'っ';
      i += 1;
      continue;
    }
    const key = KEYS.find((k) => s.startsWith(k, i));
    if (!key) return null;
    out += ROMAJI[key];
    i += key.length;
  }
  return out;
}

const KANA_ONLY = /^[ぁ-ゖー]+$/;

/** What the player typed, as hiragana, or null if it is not a kana word. */
export function normalise(input: string): string | null {
  const trimmed = input.trim().replace(/\s+/g, '');
  if (!trimmed) return null;
  const hira = /[a-zA-Z]/.test(trimmed) ? romajiToHiragana(trimmed) : toHiragana(trimmed);
  return hira && KANA_ONLY.test(hira) ? hira : null;
}

/**
 * The kana the next word has to start with. Defaults chosen here:
 * a final ー is skipped (コーヒー hands on ひ), and a small kana counts as its
 * full-size form (しゃしん would hand on ん; きんぎょ hands on よ).
 */
export function handOn(word: string): string {
  let i = word.length - 1;
  while (i > 0 && word[i] === 'ー') i -= 1;
  const c = word[i]!;
  return SMALL_TO_LARGE[c] ?? c;
}

/** The first kana of a word, as it has to match the previous word's hand-on kana. */
export function firstKana(word: string): string {
  return word[0]!;
}
