'use strict';
// Шахматы: полные правила (рокировка, взятие на проходе, превращение с выбором фигуры),
// ничьи (пат, нехватка материала, 50 ходов, троекратное повторение, по согласию), бот.
const ai = require('../bots/chess-ai');

const PROMO = ['q', 'r', 'b', 'n'];
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function create() {
  const b = Array(64).fill(null);
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c++) {
    b[c] = { t: back[c], c: 1 };
    b[8 + c] = { t: 'p', c: 1 };
    b[48 + c] = { t: 'p', c: 0 };
    b[56 + c] = { t: back[c], c: 0 };
  }
  const g = {
    b,
    turn: 0,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null,
    captured: { 0: [], 1: [] },
    last: null,
    inCheck: false,
    half: 0,          // полуходы без взятий и ходов пешкой (правило 50 ходов)
    ply: 0,
    rep: {},          // сколько раз встречалась позиция (троекратное повторение)
    draw: null,       // stalemate | material | fifty | repetition | agreed
    drawOffer: null,  // кто предложил ничью
    winner: null
  };
  g.rep[posKey(g)] = 1;
  return g;
}

function posKey(g) {
  const c = g.castling;
  return g.b.map(x => x ? (x.c ? x.t : x.t.toUpperCase()) : '.').join('') + g.turn +
    (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '') + (g.ep === null ? '-' : g.ep);
}

// Мат невозможен: только короли, король + лёгкая фигура, или только слоны на полях одного цвета
function insufficient(b) {
  const minors = [];
  for (let i = 0; i < 64; i++) {
    const x = b[i];
    if (!x || x.t === 'k') continue;
    if (x.t !== 'n' && x.t !== 'b') return false;
    minors.push({ t: x.t, sq: i });
  }
  if (minors.length <= 1) return true;
  return minors.every(m => m.t === 'b') && new Set(minors.map(m => (((m.sq / 8) | 0) + (m.sq % 8)) % 2)).size === 1;
}

function attacked(b, sq, by) {
  const r = (sq / 8) | 0, c = sq % 8;
  const pr = r + (by === 0 ? 1 : -1);
  for (const pc of [c - 1, c + 1]) {
    if (pr >= 0 && pr < 8 && pc >= 0 && pc < 8) {
      const p = b[pr * 8 + pc];
      if (p && p.c === by && p.t === 'p') return true;
    }
  }
  for (const [dr, dc] of KNIGHT) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = b[rr * 8 + cc];
      if (p && p.c === by && p.t === 'n') return true;
    }
  }
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = b[rr * 8 + cc];
      if (p && p.c === by && p.t === 'k') return true;
    }
  }
  for (const [dirs, kinds] of [[DIAG, 'bq'], [ORTHO, 'rq']]) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = b[rr * 8 + cc];
        if (p) { if (p.c === by && kinds.includes(p.t)) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}

function pseudoMoves(b, color, ep, castling) {
  const moves = [];
  const opp = 1 - color;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p.c !== color) continue;
    const r = (i / 8) | 0, c = i % 8;
    if (p.t === 'p') {
      const dir = color === 0 ? -1 : 1;
      const r1 = r + dir;
      if (r1 >= 0 && r1 < 8 && !b[r1 * 8 + c]) {
        moves.push({ from: i, to: r1 * 8 + c });
        if (r === (color === 0 ? 6 : 1) && !b[(r + dir * 2) * 8 + c]) moves.push({ from: i, to: (r + dir * 2) * 8 + c });
      }
      for (const dc of [-1, 1]) {
        const c1 = c + dc;
        if (r1 >= 0 && r1 < 8 && c1 >= 0 && c1 < 8) {
          const sq = r1 * 8 + c1, t = b[sq];
          if (t && t.c === opp) moves.push({ from: i, to: sq });
          else if (sq === ep) moves.push({ from: i, to: sq, ep: true });
        }
      }
    } else if (p.t === 'n' || p.t === 'k') {
      const steps = p.t === 'n' ? KNIGHT : DIAG.concat(ORTHO);
      for (const [dr, dc] of steps) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const sq = rr * 8 + cc, t = b[sq];
          if (!t || t.c === opp) moves.push({ from: i, to: sq });
        }
      }
      if (p.t === 'k') {
        const home = color === 0 ? 60 : 4, kR = color === 0 ? castling.wK : castling.bK, qR = color === 0 ? castling.wQ : castling.bQ;
        const rook = sq => b[sq] && b[sq].t === 'r' && b[sq].c === color;
        if (i === home && kR && !b[home + 1] && !b[home + 2] && rook(home + 3) &&
          !attacked(b, home, opp) && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) {
          moves.push({ from: home, to: home + 2, castling: 'K' });
        }
        if (i === home && qR && !b[home - 1] && !b[home - 2] && !b[home - 3] && rook(home - 4) &&
          !attacked(b, home, opp) && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) {
          moves.push({ from: home, to: home - 2, castling: 'Q' });
        }
      }
    } else {
      const dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTHO : DIAG.concat(ORTHO);
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const sq = rr * 8 + cc, t = b[sq];
          if (!t) moves.push({ from: i, to: sq });
          else { if (t.c === opp) moves.push({ from: i, to: sq }); break; }
          rr += dr; cc += dc;
        }
      }
    }
  }
  return moves;
}

function applyMove(b, m) {
  const nb = b.slice();
  const p = Object.assign({}, nb[m.from]);
  nb[m.from] = null;
  if (m.ep) nb[m.to + (p.c === 0 ? 8 : -8)] = null;
  if (m.castling === 'K') { const h = p.c === 0 ? 60 : 4; nb[h + 1] = nb[h + 3]; nb[h + 3] = null; }
  if (m.castling === 'Q') { const h = p.c === 0 ? 60 : 4; nb[h - 1] = nb[h - 4]; nb[h - 4] = null; }
  const row = (m.to / 8) | 0;
  if (p.t === 'p' && (row === 0 || row === 7)) p.t = PROMO.includes(m.promo) ? m.promo : 'q';
  nb[m.to] = p;
  return nb;
}

function legalMoves(g, color) {
  const out = [];
  for (const m of pseudoMoves(g.b, color, g.ep, g.castling)) {
    const nb = applyMove(g.b, m);
    let k = -1;
    for (let i = 0; i < 64; i++) if (nb[i] && nb[i].c === color && nb[i].t === 'k') { k = i; break; }
    if (k !== -1 && !attacked(nb, k, 1 - color)) out.push(m);
  }
  return out;
}

const isPromotion = (g, m) => g.b[m.from] && g.b[m.from].t === 'p' && (((m.to / 8) | 0) === 0 || ((m.to / 8) | 0) === 7);

function move(room, p, m) {
  const g = room.g;
  if (m.t === 'draw_offer') {
    if (g.drawOffer !== null) return;
    g.drawOffer = p;
    return;
  }
  if (m.t === 'draw_reply') {
    if (g.drawOffer === null || g.drawOffer === p) return;
    if (m.v) { g.winner = -1; g.draw = 'agreed'; }
    g.drawOffer = null;
    return;
  }
  if (m.t !== 'chess_move' || g.turn !== p) return;
  if (!Number.isInteger(m.from) || !Number.isInteger(m.to) || m.from < 0 || m.from > 63 || m.to < 0 || m.to > 63) return;

  const found = legalMoves(g, p).find(x => x.from === m.from && x.to === m.to);
  if (!found) return 'Недопустимый ход';
  if (isPromotion(g, found)) found.promo = PROMO.includes(m.promo) ? m.promo : 'q';

  const dest = g.b[found.to];
  if (dest) g.captured[p].push(dest.t);
  else if (found.ep) g.captured[p].push('p');

  if (found.from === 60) { g.castling.wK = false; g.castling.wQ = false; }
  if (found.from === 4) { g.castling.bK = false; g.castling.bQ = false; }
  if (found.from === 63 || found.to === 63) g.castling.wK = false;
  if (found.from === 56 || found.to === 56) g.castling.wQ = false;
  if (found.from === 7 || found.to === 7) g.castling.bK = false;
  if (found.from === 0 || found.to === 0) g.castling.bQ = false;

  const moving = g.b[found.from];
  g.ep = moving.t === 'p' && Math.abs(found.to - found.from) === 16 ? (found.from + found.to) / 2 : null;
  g.half = (moving.t === 'p' || dest || found.ep) ? 0 : g.half + 1;
  g.b = applyMove(g.b, found);
  g.last = { from: found.from, to: found.to };
  g.turn = 1 - p;
  g.ply++;
  g.drawOffer = null; // ход отклоняет предложение ничьей

  let king = -1;
  for (let i = 0; i < 64; i++) if (g.b[i] && g.b[i].c === g.turn && g.b[i].t === 'k') { king = i; break; }
  g.inCheck = king !== -1 && attacked(g.b, king, p);

  if (!legalMoves(g, g.turn).length) {
    if (g.inCheck) g.winner = p;
    else { g.winner = -1; g.draw = 'stalemate'; }
    return;
  }
  if (insufficient(g.b)) { g.winner = -1; g.draw = 'material'; return; }
  if (g.half >= 100) { g.winner = -1; g.draw = 'fifty'; return; }
  const key = posKey(g);
  g.rep[key] = (g.rep[key] || 0) + 1;
  if (g.rep[key] >= 3) { g.winner = -1; g.draw = 'repetition'; }
}

function view(room, p) {
  const g = room.g;
  const my = g.turn === p && g.winner === null;
  return {
    b: g.b,
    turn: g.turn,
    inCheck: g.inCheck,
    last: g.last,
    captured: g.captured,
    winner: g.winner,
    draw: g.draw,
    resigned: g.resigned === undefined ? null : g.resigned,
    drawOffer: g.drawOffer,
    ply: g.ply,
    legalMoves: my ? legalMoves(g, p).map(m => ({ from: m.from, to: m.to })) : []
  };
}

// opts.fast — сервер под нагрузкой: думаем меньше (см. botLoad в rooms.js)
function bot(room, me, opts) {
  const g = room.g;
  if (g.drawOffer !== null && g.drawOffer !== me) {
    // Соглашается на ничью, только если сам проигрывает
    return { t: 'draw_reply', v: ai.evaluate(g, me) < -250 };
  }
  if (g.turn !== me) return null;
  const legal = legalMoves(g, me);
  if (!legal.length) return null;
  const best = ai.bestMove(g, me, opts && opts.fast ? { timeMs: 25, maxDepth: 2 } : { timeMs: 160, maxDepth: 4 });
  const ok = best && legal.find(m => m.from === best.from && m.to === best.to);
  const mv = ok ? best : legal[(Math.random() * legal.length) | 0];
  return { t: 'chess_move', from: mv.from, to: mv.to, promo: mv.promo || 'q' };
}

module.exports = {
  kind: 'chess', min: 2, max: 2, bot, create, move, view,
  _: { legalMoves, insufficient, attacked, applyMove, posKey }
};
