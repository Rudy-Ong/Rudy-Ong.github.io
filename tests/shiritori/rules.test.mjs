import { readFileSync } from 'node:fs';
import { Shiritori } from './.build/game.mjs';
const words = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let fails = 0;
const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) fails++; };
let g = new Shiritori(words, () => 0);
check('starts with しりとり, needs り', g.moves[0].reading === 'しりとり' && g.needed === 'り');
check('wrong start rejected', g.answer('みかん').kind === 'invalid');
check('repeat rejected', g.answer('しりとり').kind === 'invalid');
check('one kana rejected', g.answer('り').kind === 'invalid');
let r = g.answer('ringo');
check('romaji ringo -> りんご, bot replies', r.kind === 'continue' && r.you.reading === 'りんご' && r.bot.reading.startsWith('ご'));
g = new Shiritori(words, () => 0);
r = g.answer('リス');
check('katakana リス -> りす', r.kind === 'continue' && r.you.reading === 'りす' && r.bot.reading[0] === 'す');
g = new Shiritori(words, () => 0);
r = g.answer('りもこん');
check('ending in ん loses', r.kind === 'you-lose' && g.over);
check('no moves after game over', g.answer('りす').kind === 'invalid');
g = new Shiritori(words.filter(w => w.r[0] !== 'す'), () => 0);
r = g.answer('りす');
check('bot with no す word -> you win', r.kind === 'you-win');
g = new Shiritori(words, () => 0);
g.moves.push({ by: 'bot', reading: 'きんぎょ' });
check('small ょ hands on よ', g.needed === 'よ');
g.moves.push({ by: 'bot', reading: 'こーひー' });
check('final ー skipped, hands on ひ', g.needed === 'ひ');
g = new Shiritori(words, () => 0);
r = g.answer('bishoku');
check('bishoku is wrong start (needs り)', r.kind === 'invalid');
// bot never plays a ん word, and never repeats, over many random games
let bad = 0;
for (let t = 0; t < 300; t++) {
  const gg = new Shiritori(words);
  let res = gg.answer('りす');
  while (res.kind === 'continue') {
    if (res.bot.reading.endsWith('ん')) bad++;
    const need = gg.needed;
    const cand = words.find(w => w.r[0] === need && !gg.moves.some(m => m.reading === w.r) && !w.r.endsWith('ん'));
    if (!cand) break;
    res = gg.answer(cand.r);
  }
  const seen = new Set(gg.moves.map(m => m.reading));
  if (seen.size !== gg.moves.length) bad++;
}
check('300 self-play games: no ん words or repeats from bot', bad === 0);
g = new Shiritori(words, () => 0);
check('score starts at 0', g.score === 0);
g.answer('りす');
check('score 1 after one word', g.score === 1);
const need = g.needed;
g.answer(need + 'ん');
check('a losing ん word does not add to the score', g.over && g.score === 1);
process.exit(fails ? 1 : 0);
