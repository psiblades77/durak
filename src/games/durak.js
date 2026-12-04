'use strict';
// Дурак на 2–4 игрока: подкидной и переводной. До первого отбоя — не больше 5 карт.
const { shuffle, activeSeats, nextSeat } = require('../util');

const beats = (a, c, tr) => (c.s === a.s && c.r > a.r) || (c.s === tr && a.s !== tr);

// Следующий игрок, который ещё в игре (есть карты или колода не пуста)
function nextPlayer(room, seat) {
  const g = room.g, n = room.ids.length;
  for (let step = 1; step <= n; step++) {
    const s = (seat + step) % n;
    if (room.ids[s] && (g.deck.length > 0 || (g.hands[s] && g.hands[s].length > 0))) return s;
  }
  return seat;
}

function create(room, opts) {
  const seats = activeSeats(room);
  const deck = [];
  for (let s = 0; s < 4; s++) for (let r = 6; r <= 14; r++) deck.push({ r, s });
  shuffle(deck);
  const trump = deck[0].s;
  const hands = [[], [], [], []];
  for (let i = 0; i < 6; i++) for (const p of seats) hands[p].push(deck.pop());
  // Первым ходит тот, у кого младший козырь
  let att = seats[0], minTr = 99;
  for (const p of seats) for (const c of hands[p]) if (c.s === trump && c.r < minTr) { minTr = c.r; att = p; }
  return {
    deck, trump, hands,
    table: [],
    att, def: nextSeat(room, att),
    taking: false,
    passed: [],      // кто из нападающих уже сказал «Бито/Готово» в текущем коне
    winners: [],
    fool: null,      // кто остался в дураках (-1 — ничья)
    winner: null,
    transfer: !!(opts && opts.transfer),
    beaten: false    // был ли уже хоть один отбой (до него — не больше 5 карт)
  };
}

const tableLimit = g => (g.beaten ? 6 : 5);
const undefended = g => g.table.filter(x => !x.d).length;
const ranksOnTable = g => {
  const r = new Set();
  for (const x of g.table) { r.add(x.a.r); if (x.d) r.add(x.d.r); }
  return r;
};

// Можно ли сейчас положить на стол ещё одну атакующую карту (без учёта номинала)
function roomForAttack(g) {
  const defLen = g.hands[g.def] ? g.hands[g.def].length : 0;
  return g.table.length < tableLimit(g) && undefended(g) < defLen;
}

// Можно ли перевести картой c (null — проверить только саму возможность)
function transferError(room, c) {
  const g = room.g;
  if (!g.transfer) return 'Перевести нельзя';
  if (g.taking || !g.table.length || g.table.some(x => x.d)) return 'Перевести нельзя';
  const rank = g.table[0].a.r;
  if (g.table.some(x => x.a.r !== rank)) return 'Перевести нельзя';
  if (c && c.r !== rank) return 'Перевести нельзя';
  const nd = nextPlayer(room, g.def);
  if (nd === g.def) return 'Перевести нельзя';
  const n = g.table.length + 1;
  if (n > tableLimit(g)) return 'Перевести нельзя';
  if ((g.hands[nd] || []).length < n) return 'У соперника недостаточно карт';
  return null;
}

// Кто должен сказать «Бито», чтобы кон закончился: атакующий всегда, а подкидывающие — только если
// им реально есть что подкинуть (иначе игрок без подходящих карт задерживал бы всех)
function passersNeeded(room) {
  const g = room.g;
  const ranks = ranksOnTable(g);
  const room4 = roomForAttack(g);
  return activeSeats(room).filter(s => s !== g.def && (g.hands[s] || []).length > 0 && (
    s === g.att || (room4 && g.hands[s].some(c => ranks.has(c.r)))
  ));
}

function endRound(room) {
  const g = room.g;
  const oldAtt = g.att, oldDef = g.def, wasTaking = g.taking;
  g.passed = [];
  if (wasTaking) {
    for (const pair of g.table) {
      g.hands[oldDef].push(pair.a);
      if (pair.d) g.hands[oldDef].push(pair.d);
    }
    g.taking = false;
  } else {
    g.beaten = true;
  }
  g.table = [];

  // Добор: сначала нападавшие по кругу, защитник последним
  const order = [];
  let cur = oldAtt;
  for (let step = 0; step < room.ids.length; step++) {
    if (room.ids[cur] && cur !== oldDef) order.push(cur);
    cur = (cur + 1) % room.ids.length;
  }
  if (room.ids[oldDef]) order.push(oldDef);
  for (const pl of order) {
    while (g.hands[pl] && g.hands[pl].length < 6 && g.deck.length > 0) g.hands[pl].push(g.deck.pop());
  }

  if (wasTaking) {
    g.att = nextPlayer(room, oldDef);
  } else {
    const defIn = (g.hands[oldDef] && g.hands[oldDef].length > 0) || g.deck.length > 0;
    g.att = defIn ? oldDef : nextPlayer(room, oldDef);
  }
  g.def = nextPlayer(room, g.att);
}

function checkEnd(room) {
  const g = room.g;
  if (g.deck.length || g.table.length) return;
  for (let i = 0; i < room.ids.length; i++) {
    if (room.ids[i] && g.hands[i] && !g.hands[i].length && !g.winners.includes(i)) g.winners.push(i);
  }
  const withCards = [];
  for (let i = 0; i < room.ids.length; i++) if (room.ids[i] && g.hands[i] && g.hands[i].length) withCards.push(i);
  if (withCards.length > 1) return;
  if (!withCards.length) { g.winner = -1; g.fool = -1; }
  else { g.fool = withCards[0]; g.winner = g.winners.length ? g.winners[0] : withCards[0]; }
}

function move(room, p, m) {
  const g = room.g;
  const tr = g.trump;

  if (m.t === 'card' || m.t === 'transfer') {
    if (!Number.isInteger(m.r) || !Number.isInteger(m.s)) return 'Неверная карта';
    const hand = g.hands[p];
    if (!hand) return 'Ошибка игрока';
    const idx = hand.findIndex(c => c.r === m.r && c.s === m.s);
    if (idx < 0) return 'Карты нет в руке';
    const card = hand[idx];

    if (p === g.def) {
      if (m.t === 'transfer') {
        const e = transferError(room, card);
        if (e) return e;
        hand.splice(idx, 1);
        g.table.push({ a: card, d: null });
        g.att = g.def;
        g.def = nextPlayer(room, g.def);
        g.passed = [];
        return;
      }
      if (g.taking) return 'Вы уже берете карты';
      const target = g.table.find(x => !x.d);
      if (!target) return 'Нечего отбивать';
      if (!beats(target.a, card, tr)) return 'Карта не бьет';
      hand.splice(idx, 1);
      target.d = card;
      g.passed = []; // на столе новый номинал — подкидывающие снова могут ходить
    } else {
      if (m.t === 'transfer') return 'Перевести нельзя';
      if (g.table.length >= tableLimit(g)) return g.beaten ? 'Максимум 6 карт на столе' : 'До первого отбоя — не больше 5 карт';
      // Неотбитых карт не может быть больше, чем карт у защитника, — в том числе когда он уже берёт
      if (undefended(g) >= (g.hands[g.def] || []).length) return 'У защитника недостаточно карт';
      if (!g.table.length) {
        if (p !== g.att) return 'Первым ходит атакующий';
      } else if (!ranksOnTable(g).has(card.r)) {
        return 'Нельзя подкинуть эту карту';
      }
      hand.splice(idx, 1);
      g.table.push({ a: card, d: null });
      g.passed = [];
    }
  } else if (m.t === 'take' && p === g.def) {
    if (!g.table.length || g.taking) return;
    g.taking = true;
  } else if (m.t === 'done' && p !== g.def) {
    if (!g.table.length) return;
    if (!g.taking && g.table.some(x => !x.d)) return 'Сначала отбейте все карты';
    if (!g.passed.includes(p)) g.passed.push(p);
  } else {
    return;
  }
  // Кон заканчивается, когда все карты отбиты (или защитник берёт) и «Бито» сказали все, кому есть
  // что подкинуть. Если подкинуть некому (у атакующего кончились карты) — заканчивается сам
  if (g.table.length && (g.taking || g.table.every(x => x.d)) && passersNeeded(room).every(s => g.passed.includes(s))) endRound(room);
  checkEnd(room);
}

// Сдавшийся остаётся в дураках
function resign(room, p) {
  const g = room.g;
  const others = activeSeats(room).filter(s => s !== p);
  g.fool = p;
  g.winner = g.winners.length ? g.winners[0] : others[0];
}

function view(room, p) {
  const g = room.g;
  const opps = [];
  for (let i = 0; i < room.ids.length; i++) {
    if (i !== p && room.ids[i]) {
      opps.push({ seat: i, name: room.names[i], count: g.hands[i] ? g.hands[i].length : 0, done: g.winners.includes(i) });
    }
  }
  const mine = p >= 0 && g.hands[p] ? g.hands[p] : [];
  return {
    hand: mine,
    opps,
    opp: opps[0] ? opps[0].count : 0,
    deck: g.deck.length,
    trump: g.trump,
    tc: g.deck[0] || null,
    table: g.table,
    att: g.att,
    def: g.def,
    taking: g.taking,
    passed: g.passed,
    winner: g.winner,
    winners: g.winners,
    fool: g.fool,
    transfer: !!g.transfer,
    limit: tableLimit(g),
    canTransfer: p === g.def && g.winner === null && !transferError(room, null)
  };
}

// ---------- Бот ----------
const cardCost = (c, tr) => c.r + (c.s === tr ? 20 : 0);

function bot(room, me) {
  const g = room.g, tr = g.trump;
  const hand = g.hands[me];
  if (!hand || !hand.length) return null;

  if (me === g.def) {
    if (g.taking) return null;
    const target = g.table.find(x => !x.d);
    if (!target) return null;
    // Перевод недорогой картой выгоднее, чем отбиваться
    if (!transferError(room, null)) {
      const tc = hand.filter(c => c.r === target.a.r && c.s !== tr).sort((a, b) => a.r - b.r)[0];
      if (tc && (tc.r <= 11 || g.deck.length === 0)) return { t: 'transfer', r: tc.r, s: tc.s };
    }
    const options = hand.filter(c => beats(target.a, c, tr)).sort((a, b) => cardCost(a, tr) - cardCost(b, tr));
    const best = options[0];
    if (!best) return { t: 'take' };
    // Не тратим старший козырь на мелочь в начале игры — лучше взять
    const open = undefended(g);
    if (best.s === tr && best.r >= 12 && g.deck.length > 8 && open + g.table.length <= 2) return { t: 'take' };
    return { t: 'card', r: best.r, s: best.s };
  }

  if (!g.table.length) {
    if (me !== g.att) return null;
    // Заходим с младшей некозырной, лучше — с той, которых несколько (их потом можно подкинуть)
    const count = {};
    hand.forEach(c => { count[c.r] = (count[c.r] || 0) + 1; });
    const sorted = hand.slice().sort((a, b) => (cardCost(a, tr) - (count[a.r] > 1 ? 3 : 0)) - (cardCost(b, tr) - (count[b.r] > 1 ? 3 : 0)));
    return { t: 'card', r: sorted[0].r, s: sorted[0].s };
  }

  const allBeaten = !g.table.some(x => !x.d);
  if (!(allBeaten || g.taking) || g.passed.includes(me)) return null;
  if (roomForAttack(g)) {
    const ranks = ranksOnTable(g);
    const tossable = hand.filter(c => ranks.has(c.r) && (c.s !== tr || g.deck.length === 0)).sort((a, b) => a.r - b.r);
    // Когда защитник берёт — отдаём только мелочь
    const t = tossable.find(c => !g.taking || c.r <= 10 || g.deck.length === 0);
    if (t) return { t: 'card', r: t.r, s: t.s };
  }
  return { t: 'done' };
}

module.exports = {
  kind: 'durak', min: 2, max: 4, bot, create, move, view, resign,
  options: o => ({ transfer: !!(o && o.transfer) }),
  // для тестов
  _: { passersNeeded, transferError, tableLimit }
};
