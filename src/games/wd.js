'use strict';
// Wordies: один загадывает слово или фразу, другой отгадывает за 6 попыток
const { nextSeat } = require('../util');
const words = require('../bots/words');

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

// 2 — буква на месте, 1 — есть в слове, 0 — нет, -1 — пробел
function score(word, guess) {
  const r = Array(word.length).fill(0), cnt = {};
  for (let i = 0; i < word.length; i++) {
    if (word[i] === ' ') r[i] = -1;
    else if (guess[i] === word[i]) r[i] = 2;
    else cnt[word[i]] = (cnt[word[i]] || 0) + 1;
  }
  for (let i = 0; i < word.length; i++) if (r[i] === 0 && cnt[guess[i]] > 0) { r[i] = 1; cnt[guess[i]]--; }
  return r;
}

const create = () => ({ phase: 'who', setter: null, word: null, guesses: [], winner: null });

function move(room, p, m) {
  const g = room.g;
  if (g.phase === 'who' && m.t === 'wsetter') {
    g.setter = m.who === 'me' ? p : nextSeat(room, p);
    g.phase = 'set';
  } else if (g.phase === 'set' && m.t === 'word' && p === g.setter) {
    const w = norm(m.w);
    if (w.length < 3 || w.length > 15 || !/^\p{L}+( \p{L}+)*$/u.test(w)) return 'Слово: 3–15 символов, только буквы и пробелы';
    g.word = w;
    g.phase = 'guess';
  } else if (g.phase === 'guess' && m.t === 'guess' && p !== g.setter) {
    const L = norm(m.w).replace(/ /g, ''), n = g.word.replace(/ /g, '').length;
    if (L.length !== n) return 'Нужно букв: ' + n;
    if (!/^\p{L}+$/u.test(L)) return 'Только буквы и пробелы';
    let k = 0;
    const gs = [...g.word].map(ch => ch === ' ' ? ' ' : L[k++]).join('');
    const r = score(g.word, gs);
    g.guesses.push({ w: gs, r });
    if (r.every(x => x !== 0 && x !== 1)) { g.winner = p; g.phase = 'done'; }
    else if (g.guesses.length >= 6) { g.winner = g.setter; g.phase = 'done'; }
  }
}

const view = (room, p) => {
  const g = room.g;
  return {
    phase: g.phase, setter: g.setter,
    pat: g.word ? g.word.replace(/\S/g, '•') : null,
    guesses: g.guesses,
    word: (g.winner !== null || (p >= 0 && p === g.setter)) ? g.word : null,
    winner: g.winner
  };
};

function bot(room, me) {
  const g = room.g, lang = room.lang === 'en' ? 'en' : 'ru';
  if (g.phase === 'set' && g.setter === me) return { t: 'word', w: words.wordFor(lang) };
  if (g.phase === 'guess' && g.setter !== me) {
    return { t: 'guess', w: words.guessFor(lang, g.word.replace(/\S/g, '•'), g.guesses, score) };
  }
  return null;
}

module.exports = { kind: 'wd', min: 2, max: 2, botDelay: 1500, create, move, view, bot, _: { score, norm } };
