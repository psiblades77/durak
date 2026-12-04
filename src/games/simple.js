'use strict';
// Крестики-нолики, 4 в ряд, камень-ножницы-бумага
const { nextSeat } = require('../util');

const L3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

const ttt = {
  kind: 'ttt', min: 2, max: 2,
  create: () => ({ b: Array(9).fill(-1), turn: 0, winner: null, line: null }),
  move(room, p, m) {
    const g = room.g;
    if (m.t !== 'cell' || g.turn !== p || !Number.isInteger(m.i) || m.i < 0 || m.i > 8 || g.b[m.i] !== -1) return;
    g.b[m.i] = p;
    const l = L3.find(line => line.every(i => g.b[i] === p));
    if (l) { g.winner = p; g.line = l; }
    else if (g.b.every(x => x >= 0)) g.winner = -1;
    else g.turn = nextSeat(room, p);
  },
  view: room => ({ b: room.g.b, turn: room.g.turn, winner: room.g.winner, line: room.g.line }),
  bot(room, me) {
    const g = room.g;
    if (g.turn !== me) return null;
    const opp = 1 - me;
    const empty = g.b.map((v, i) => v === -1 ? i : -1).filter(i => i >= 0);
    const wins = who => empty.find(i => L3.some(l => l.includes(i) && l.every(j => j === i || g.b[j] === who)));
    let i = wins(me);
    if (i === undefined) i = wins(opp);
    // Иногда ошибается, иначе у бота невозможно выиграть
    if (i === undefined && g.b[4] === -1) i = 4;
    if (i === undefined) {
      const corners = [0, 2, 6, 8].filter(c => g.b[c] === -1);
      const pool = corners.length && Math.random() < 0.75 ? corners : empty;
      i = pool[(Math.random() * pool.length) | 0];
    }
    return { t: 'cell', i };
  }
};

function line4(b, i, p) {
  const r = (i / 7) | 0, c = i % 7;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [i];
    for (const s of [1, -1]) {
      for (let k = 1; k < 4; k++) {
        const rr = r + dr * k * s, cc = c + dc * k * s;
        if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || b[rr * 7 + cc] !== p) break;
        cells.push(rr * 7 + cc);
      }
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}
const dropRow = (b, c) => { let r = 5; while (r >= 0 && b[r * 7 + c] !== -1) r--; return r; };

const c4 = {
  kind: 'c4', min: 2, max: 2,
  create: () => ({ b: Array(42).fill(-1), turn: 0, winner: null, line: null }),
  move(room, p, m) {
    const g = room.g;
    if (m.t !== 'col' || g.turn !== p || !Number.isInteger(m.c) || m.c < 0 || m.c > 6) return;
    const r = dropRow(g.b, m.c);
    if (r < 0) return;
    const i = r * 7 + m.c;
    g.b[i] = p;
    const l = line4(g.b, i, p);
    if (l) { g.winner = p; g.line = l; }
    else if (g.b.every(x => x >= 0)) g.winner = -1;
    else g.turn = nextSeat(room, p);
  },
  view: room => ({ b: room.g.b, turn: room.g.turn, winner: room.g.winner, line: room.g.line }),
  bot(room, me) {
    const g = room.g, b = g.b.slice(), opp = 1 - me;
    if (g.turn !== me) return null;
    const cols = [3, 2, 4, 1, 5, 0, 6].filter(c => b[c] === -1);
    if (!cols.length) return null;
    const winsAt = (c, who) => {
      const r = dropRow(b, c);
      if (r < 0) return false;
      b[r * 7 + c] = who;
      const w = !!line4(b, r * 7 + c, who);
      b[r * 7 + c] = -1;
      return w;
    };
    for (const c of cols) if (winsAt(c, me)) return { t: 'col', c };
    for (const c of cols) if (winsAt(c, opp)) return { t: 'col', c };
    // Не кладём фишку под выигрышное поле соперника
    const safe = cols.filter(c => {
      const r = dropRow(b, c);
      b[r * 7 + c] = me;
      const bad = winsAt(c, opp);
      b[r * 7 + c] = -1;
      return !bad;
    });
    const pool = safe.length ? safe : cols;
    // Чаще центр, но с небольшой случайностью
    const c = Math.random() < 0.8 ? pool[0] : pool[(Math.random() * pool.length) | 0];
    return { t: 'col', c };
  }
};

const rps = {
  kind: 'rps', min: 2, max: 2,
  create: () => ({ picks: [null, null, null, null], wins: [0, 0, 0, 0], last: null, round: 0, winner: null }),
  move(room, p, m) {
    const g = room.g;
    if (m.t !== 'rps' || g.picks[p] !== null || ![0, 1, 2].includes(m.v)) return;
    g.picks[p] = m.v;
    const opp = nextSeat(room, p);
    if (g.picks[opp] === null) return;
    const a = g.picks[p], b = g.picks[opp];
    const w = a === b ? -1 : (a - b + 3) % 3 === 1 ? p : opp;
    g.last = { p: [g.picks[0], g.picks[1]], w };
    g.round++;
    if (w >= 0 && ++g.wins[w] >= 3) g.winner = w;
    g.picks = [null, null, null, null];
  },
  view: (room, p) => {
    const g = room.g;
    return {
      mine: p >= 0 ? g.picks[p] : null,
      opp: p >= 0 ? g.picks[nextSeat(room, p)] !== null : false,
      ready: [g.picks[0] !== null, g.picks[1] !== null],
      last: g.last, wins: g.wins, round: g.round, winner: g.winner
    };
  },
  bot(room, me) {
    const g = room.g;
    return g.picks[me] === null ? { t: 'rps', v: (Math.random() * 3) | 0 } : null;
  }
};

module.exports = { ttt, c4, rps, _: { line4 } };
