'use strict';
// Шахматный бот: альфа-бета с итеративным углублением, тихий поиск по взятиям,
// оценка «материал + позиционные таблицы». Ограничен по времени, чтобы не блокировать сервер.
// Доска: Int8Array(64), индекс 0 — a8 (как на сервере), белые > 0, чёрные < 0.

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const VAL = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const MATE = 100000;
const INF = 1e9;

// Таблицы для белых, строка 0 — восьмая горизонталь (Tomasz Michniewski, «Simplified Evaluation Function»)
const PST = [null,
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
];
const KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];

// Предрасчёт ходов коня, короля, лучей и полей, откуда пешка бьёт
const KN = [], KG = [], RAYS = [], PAWN_FROM = [[], []];
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];
for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3, c = sq & 7;
  const inb = (rr, cc) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8;
  KN[sq] = []; KG[sq] = []; RAYS[sq] = [];
  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) if (inb(r + dr, c + dc)) KN[sq].push((r + dr) * 8 + c + dc);
  for (const [dr, dc] of DIRS) if (inb(r + dr, c + dc)) KG[sq].push((r + dr) * 8 + c + dc);
  for (const [dr, dc] of DIRS) {
    const ray = [];
    for (let rr = r + dr, cc = c + dc; inb(rr, cc); rr += dr, cc += dc) ray.push(rr * 8 + cc);
    RAYS[sq].push(ray);
  }
  // белая пешка бьёт вверх (r-1), значит поле sq атакует белая пешка с r+1
  PAWN_FROM[0][sq] = [-1, 1].filter(dc => inb(r + 1, c + dc)).map(dc => (r + 1) * 8 + c + dc);
  PAWN_FROM[1][sq] = [-1, 1].filter(dc => inb(r - 1, c + dc)).map(dc => (r - 1) * 8 + c + dc);
}
const CR_MASK = new Array(64).fill(15);
CR_MASK[60] = 12; CR_MASK[63] = 14; CR_MASK[56] = 13;
CR_MASK[4] = 3; CR_MASK[7] = 11; CR_MASK[0] = 7;

// Атакует ли сторона by (0 — белые) поле sq
function attacked(bd, sq, by) {
  const s = by === 0 ? 1 : -1;
  for (const f of PAWN_FROM[by][sq]) if (bd[f] === s * P) return true;
  for (const f of KN[sq]) if (bd[f] === s * N) return true;
  for (const f of KG[sq]) if (bd[f] === s * K) return true;
  const rays = RAYS[sq];
  for (let d = 0; d < 8; d++) {
    const ray = rays[d];
    for (let i = 0; i < ray.length; i++) {
      const v = bd[ray[i]];
      if (!v) continue;
      if ((v > 0) === (by === 0)) {
        const t = v > 0 ? v : -v;
        if (t === Q || (d < 4 ? t === B : t === R)) return true;
      }
      break;
    }
  }
  return false;
}

const enc = (from, to, promo, flag) => from | (to << 6) | (promo << 12) | (flag << 15);

function gen(s, out, capsOnly) {
  const bd = s.bd, white = s.side === 0;
  for (let sq = 0; sq < 64; sq++) {
    const pc = bd[sq];
    if (!pc || (pc > 0) !== white) continue;
    const t = pc > 0 ? pc : -pc;
    if (t === P) {
      const r = sq >> 3, c = sq & 7, dir = white ? -8 : 8, to = sq + dir, tr = to >> 3, last = white ? 0 : 7;
      if (bd[to] === 0 && (!capsOnly || tr === last)) {
        if (tr === last) for (const p of [Q, N, R, B]) out.push(enc(sq, to, p, 0));
        else {
          out.push(enc(sq, to, 0, 0));
          if (!capsOnly && r === (white ? 6 : 1) && bd[to + dir] === 0) out.push(enc(sq, to + dir, 0, 4));
        }
      }
      for (let dc = -1; dc <= 1; dc += 2) {
        const cc = c + dc;
        if (cc < 0 || cc > 7) continue;
        const t2 = to + dc, v = bd[t2];
        if (v && (v > 0) !== white) {
          if (tr === last) for (const p of [Q, N, R, B]) out.push(enc(sq, t2, p, 0));
          else out.push(enc(sq, t2, 0, 0));
        } else if (t2 === s.ep) out.push(enc(sq, t2, 0, 1));
      }
    } else if (t === N || t === K) {
      const tbl = t === N ? KN[sq] : KG[sq];
      for (let i = 0; i < tbl.length; i++) {
        const to = tbl[i], v = bd[to];
        if (v === 0) { if (!capsOnly) out.push(enc(sq, to, 0, 0)); }
        else if ((v > 0) !== white) out.push(enc(sq, to, 0, 0));
      }
      if (t === K && !capsOnly) {
        const opp = white ? 1 : 0, rook = white ? R : -R;
        if (white && sq === 60) {
          if ((s.castle & 1) && !bd[61] && !bd[62] && bd[63] === rook && !attacked(bd, 60, opp) && !attacked(bd, 61, opp) && !attacked(bd, 62, opp)) out.push(enc(60, 62, 0, 2));
          if ((s.castle & 2) && !bd[59] && !bd[58] && !bd[57] && bd[56] === rook && !attacked(bd, 60, opp) && !attacked(bd, 59, opp) && !attacked(bd, 58, opp)) out.push(enc(60, 58, 0, 2));
        } else if (!white && sq === 4) {
          if ((s.castle & 4) && !bd[5] && !bd[6] && bd[7] === rook && !attacked(bd, 4, opp) && !attacked(bd, 5, opp) && !attacked(bd, 6, opp)) out.push(enc(4, 6, 0, 2));
          if ((s.castle & 8) && !bd[3] && !bd[2] && !bd[1] && bd[0] === rook && !attacked(bd, 4, opp) && !attacked(bd, 3, opp) && !attacked(bd, 2, opp)) out.push(enc(4, 2, 0, 2));
        }
      }
    } else {
      const d0 = t === R ? 4 : 0, d1 = t === B ? 4 : 8;
      for (let d = d0; d < d1; d++) {
        const ray = RAYS[sq][d];
        for (let i = 0; i < ray.length; i++) {
          const to = ray[i], v = bd[to];
          if (v === 0) { if (!capsOnly) out.push(enc(sq, to, 0, 0)); continue; }
          if ((v > 0) !== white) out.push(enc(sq, to, 0, 0));
          break;
        }
      }
    }
  }
}

function make(s, m) {
  const bd = s.bd, from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = m >> 15;
  const pc = bd[from];
  s.stack.push(bd[to], s.castle, s.ep, pc);
  bd[to] = promo ? (pc > 0 ? promo : -promo) : pc;
  bd[from] = 0;
  if (flag & 1) {
    const cs = pc > 0 ? to + 8 : to - 8;
    s.stack.push(bd[cs]);
    bd[cs] = 0;
  }
  if (flag & 2) {
    if (to === from + 2) { bd[from + 1] = bd[from + 3]; bd[from + 3] = 0; }
    else { bd[from - 1] = bd[from - 4]; bd[from - 4] = 0; }
  }
  if (pc === K) s.king[0] = to;
  else if (pc === -K) s.king[1] = to;
  s.castle &= CR_MASK[from] & CR_MASK[to];
  s.ep = (flag & 4) ? (from + to) >> 1 : -1;
  s.side ^= 1;
}

function unmake(s, m) {
  const bd = s.bd, from = m & 63, to = (m >> 6) & 63, flag = m >> 15;
  s.side ^= 1;
  let epCap = 0;
  if (flag & 1) epCap = s.stack.pop();
  const pc = s.stack.pop();
  s.ep = s.stack.pop();
  s.castle = s.stack.pop();
  const cap = s.stack.pop();
  bd[from] = pc;
  bd[to] = cap;
  if (flag & 1) bd[pc > 0 ? to + 8 : to - 8] = epCap;
  if (flag & 2) {
    if (to === from + 2) { bd[from + 3] = bd[from + 1]; bd[from + 1] = 0; }
    else { bd[from - 4] = bd[from - 1]; bd[from - 1] = 0; }
  }
  if (pc === K) s.king[0] = from;
  else if (pc === -K) s.king[1] = from;
}

// Оценка с точки зрения белых
function evalWhite(bd) {
  let mg = 0, eg = 0, phase = 0, wb = 0, bb = 0;
  for (let sq = 0; sq < 64; sq++) {
    const pc = bd[sq];
    if (!pc) continue;
    const white = pc > 0, t = white ? pc : -pc, sg = white ? 1 : -1;
    const idx = white ? sq : ((7 - (sq >> 3)) << 3) | (sq & 7);
    phase += PHASE[t];
    if (t === K) { mg += sg * PST[K][idx]; eg += sg * KING_END[idx]; continue; }
    if (t === B) { if (white) wb++; else bb++; }
    const v = VAL[t] + PST[t][idx];
    mg += sg * v; eg += sg * v;
  }
  if (phase > 24) phase = 24;
  let score = (mg * phase + eg * (24 - phase)) / 24;
  if (wb >= 2) score += 30;
  if (bb >= 2) score -= 30;
  return score;
}
const evalSide = s => (s.side === 0 ? 1 : -1) * evalWhite(s.bd);

function orderMoves(s, moves, first, killers) {
  const bd = s.bd, scores = new Map();
  for (const m of moves) {
    let sc = 0;
    if (m === first) sc = 1e7;
    else {
      const to = (m >> 6) & 63, victim = bd[to], promo = (m >> 12) & 7;
      if (victim) sc = 1e5 + 10 * VAL[victim > 0 ? victim : -victim] - VAL[Math.abs(bd[m & 63])];
      else if ((m >> 15) & 1) sc = 1e5 + 900;
      if (promo) sc += 9e4 + VAL[promo];
      if (!sc && killers && (killers[0] === m || killers[1] === m)) sc = 5e4;
    }
    scores.set(m, sc);
  }
  moves.sort((a, b) => scores.get(b) - scores.get(a));
}

function tick(s) {
  if ((++s.nodes & 511) === 0 && Date.now() > s.deadline) s.stop = true;
  return s.stop;
}

function qsearch(s, alpha, beta, qd) {
  if (tick(s)) return 0;
  const stand = evalSide(s);
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (qd > 6) return stand;
  const moves = [];
  gen(s, moves, true);
  orderMoves(s, moves, 0, null);
  for (const m of moves) {
    make(s, m);
    if (attacked(s.bd, s.king[s.side ^ 1], s.side)) { unmake(s, m); continue; }
    const sc = -qsearch(s, -beta, -alpha, qd + 1);
    unmake(s, m);
    if (s.stop) return 0;
    if (sc >= beta) return sc;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function search(s, depth, alpha, beta, ply) {
  if (tick(s)) return 0;
  const inCheck = attacked(s.bd, s.king[s.side], s.side ^ 1);
  if (inCheck && ply < 10) depth++;
  if (depth <= 0) return qsearch(s, alpha, beta, 0);
  const moves = [];
  gen(s, moves, false);
  const killers = s.killers[ply] || (s.killers[ply] = [0, 0]);
  orderMoves(s, moves, 0, killers);
  let legal = 0, best = -INF;
  for (const m of moves) {
    make(s, m);
    if (attacked(s.bd, s.king[s.side ^ 1], s.side)) { unmake(s, m); continue; }
    legal++;
    const sc = -search(s, depth - 1, -beta, -alpha, ply + 1);
    unmake(s, m);
    if (s.stop) return 0;
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) {
      if (!s.bd[(m >> 6) & 63] && killers[0] !== m) { killers[1] = killers[0]; killers[0] = m; }
      break;
    }
  }
  if (!legal) return inCheck ? -MATE + ply : 0;
  return best;
}

const CODE = { p: P, n: N, b: B, r: R, q: Q, k: K };
const PROMO_NAME = { [Q]: 'q', [R]: 'r', [B]: 'b', [N]: 'n' };

function fromGame(g) {
  const bd = new Int8Array(64), king = [-1, -1];
  for (let i = 0; i < 64; i++) {
    const x = g.b[i];
    if (!x) continue;
    bd[i] = x.c === 0 ? CODE[x.t] : -CODE[x.t];
    if (x.t === 'k') king[x.c] = i;
  }
  const c = g.castling;
  return {
    bd, king, side: g.turn,
    castle: (c.wK ? 1 : 0) | (c.wQ ? 2 : 0) | (c.bK ? 4 : 0) | (c.bQ ? 8 : 0),
    ep: g.ep === null ? -1 : g.ep,
    stack: [], killers: [], nodes: 0, stop: false, deadline: 0
  };
}

// Лучший ход для стороны me ({from, to, promo}) или null
function bestMove(g, me, opts) {
  opts = opts || {};
  const s = fromGame(g);
  if (s.side !== me || s.king[me] < 0) return null;
  s.deadline = Date.now() + (opts.timeMs || 150);
  const root = [];
  gen(s, root, false);
  const legal = root.filter(m => {
    make(s, m);
    const ok = !attacked(s.bd, s.king[s.side ^ 1], s.side);
    unmake(s, m);
    return ok;
  });
  if (!legal.length) return null;
  // Небольшой шум, чтобы бот не играл одно и то же. Окно поиска расширено на величину шума:
  // ходы, близкие к лучшему, получают точную оценку, а заметно худшие не могут его обогнать
  const NM = opts.noise === undefined ? 12 : opts.noise;
  const noise = new Map(legal.map(m => [m, Math.random() * NM]));
  let best = legal[0];
  for (let depth = 1; depth <= (opts.maxDepth || 4); depth++) {
    orderMoves(s, legal, best, null);
    let alpha = -INF, curBest = 0, curScore = -INF;
    for (const m of legal) {
      make(s, m);
      const sc = -search(s, depth - 1, -INF, -(alpha - NM), 1);
      unmake(s, m);
      if (s.stop) break;
      const noisy = sc + noise.get(m);
      if (noisy > curScore) { curScore = noisy; curBest = m; }
      if (sc > alpha) alpha = sc;
    }
    if (s.stop) {
      // Незаконченная итерация: берём её лучший ход, только если он найден после проверки прежнего лучшего
      if (curBest && curScore > -INF && legal[0] === best && curBest !== best) best = curBest;
      break;
    }
    best = curBest;
    if (curScore > MATE - 200) break;
  }
  return { from: best & 63, to: (best >> 6) & 63, promo: PROMO_NAME[(best >> 12) & 7] || null };
}

// Статическая оценка позиции для стороны me (в сантипешках)
function evaluate(g, me) {
  return (me === 0 ? 1 : -1) * evalWhite(fromGame(g).bd);
}

module.exports = { bestMove, evaluate };
