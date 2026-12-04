'use strict';
// Мемори: 16 карточек, найди пары. Совпала пара — ходишь ещё раз.
const { shuffle, activeSeats, nextSeat } = require('../util');

const ICONS = ['sun', 'moon', 'star', 'bolt', 'leaf', 'drop', 'heart', 'gem'];

function create() {
  return {
    cards: shuffle(ICONS.concat(ICONS)),
    opened: [],
    matched: Array(16).fill(-1),
    scores: [0, 0, 0, 0],
    seen: [],        // какие карточки уже открывались (память бота)
    turn: 0,
    closing: false,
    winner: null
  };
}

function finish(room) {
  const g = room.g;
  let best = -1, max = -1, tie = false;
  for (const s of activeSeats(room)) {
    const sc = g.scores[s] || 0;
    if (sc > max) { max = sc; best = s; tie = false; }
    else if (sc === max) tie = true;
  }
  g.winner = tie ? -1 : best;
}

// Закрыть открытую несовпавшую пару и передать ход
function closePair(room) {
  const g = room.g;
  g.opened = [];
  g.turn = nextSeat(room, g.turn);
  g.closing = false;
}

function move(room, p, m, ctx) {
  const g = room.g;
  if (g.closing || m.t !== 'flip' || g.turn !== p) return;
  const i = m.i;
  if (!Number.isInteger(i) || i < 0 || i >= 16) return;
  if (g.matched[i] !== -1 || g.opened.includes(i) || g.opened.length >= 2) return;
  g.opened.push(i);
  if (!g.seen.includes(i)) g.seen.push(i);
  if (g.opened.length < 2) return;
  const [a, b] = g.opened;
  if (g.cards[a] === g.cards[b]) {
    g.matched[a] = g.matched[b] = p;
    g.scores[p]++;
    g.opened = [];
    if (g.matched.every(x => x >= 0)) finish(room);
  } else {
    // Пара не совпала: показываем её чуть больше секунды, потом ход переходит
    g.closing = true;
    if (ctx) ctx.later(1100, () => closePair(room));
  }
}

function view(room) {
  const g = room.g;
  return {
    cards: g.cards.map((v, i) => (g.opened.includes(i) || g.matched[i] >= 0) ? v : null),
    opened: g.opened,
    matched: g.matched,
    scores: g.scores,
    turn: g.turn,
    closing: g.closing,
    winner: g.winner
  };
}

// Бот помнит открывавшиеся карточки, но иногда забывает
function bot(room, me) {
  const g = room.g;
  if (g.turn !== me || g.closing || g.winner !== null) return null;
  const free = [];
  for (let i = 0; i < 16; i++) if (g.matched[i] < 0 && !g.opened.includes(i)) free.push(i);
  if (!free.length) return null;
  const remembers = i => g.seen.includes(i) && Math.random() < 0.8;
  const known = free.filter(remembers);
  const unseen = free.filter(i => !g.seen.includes(i));
  const any = arr => arr[(Math.random() * arr.length) | 0];

  if (g.opened.length === 1) {
    const first = g.opened[0];
    const pair = known.find(i => g.cards[i] === g.cards[first]);
    return { t: 'flip', i: pair !== undefined ? pair : any(unseen.length ? unseen : free) };
  }
  for (const i of known) {
    const j = known.find(k => k !== i && g.cards[k] === g.cards[i]);
    if (j !== undefined) return { t: 'flip', i };
  }
  return { t: 'flip', i: any(unseen.length ? unseen : free) };
}

module.exports = { kind: 'memo', min: 2, max: 2, create, move, view, bot, closePair };
