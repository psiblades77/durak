'use strict';
// Морской бой: поле 10×10, флот 4+3+3+2+2+2+1+1+1+1 палуб. Корабли не касаются друг друга даже углами.
// Сначала каждый расставляет флот (или берёт случайную расстановку), потом стреляют по очереди.
// Попал — стреляешь ещё раз. Вокруг потопленного корабля клетки отмечаются промахами сами.

const N = 10;
const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
// Значения в shots: 0 — не стреляли, 1 — мимо, 2 — попадание, 3 — клетка рядом с потопленным кораблём
const MISS = 1, HIT = 2, NEAR = 3;

const endR = s => s.r + (s.v ? s.n - 1 : 0);
const endC = s => s.c + (s.v ? 0 : s.n - 1);
const cellsOf = s => Array.from({ length: s.n }, (_, k) => (s.r + (s.v ? k : 0)) * N + s.c + (s.v ? 0 : k));

// Встаёт ли корабль s на поле к остальным кораблям (skip — индекс самого корабля при перестановке)
function fits(ships, s, skip) {
  if (s.r < 0 || s.c < 0 || endR(s) >= N || endC(s) >= N) return false;
  return ships.every((o, j) => j === skip || endR(s) < o.r - 1 || s.r > endR(o) + 1 || endC(s) < o.c - 1 || s.c > endC(o) + 1);
}

function randomFleet() {
  for (;;) {
    const ships = [];
    for (const n of FLEET) {
      for (let t = 0; t < 300; t++) {
        const v = Math.random() < 0.5;
        const s = { n, v, r: (Math.random() * (N - (v ? n - 1 : 0))) | 0, c: (Math.random() * (N - (v ? 0 : n - 1))) | 0 };
        if (fits(ships, s)) { ships.push(s); break; }
      }
    }
    if (ships.length === FLEET.length) return ships;
  }
}

// Правильный ли флот: нужные корабли, на поле, не касаются
function validFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return false;
  const sizes = ships.map(s => s && s.n).sort((a, b) => b - a);
  if (sizes.some((n, i) => n !== FLEET[i])) return false;
  return ships.every((s, i) => [s.r, s.c].every(Number.isInteger) && typeof s.v === 'boolean' && fits(ships.slice(0, i), s));
}

const shipAt = (ships, i) => ships.findIndex(s => cellsOf(s).includes(i));
const isSunk = (s, shots) => cellsOf(s).every(i => shots[i] === HIT);

function neighbours(i) {
  const r = (i / N) | 0, c = i % N, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc;
    if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) out.push(rr * N + cc);
  }
  return out;
}

function create() {
  return {
    phase: 'place',                       // place → play → done
    fleets: [randomFleet(), randomFleet()],
    ready: [false, false],
    shots: [Array(N * N).fill(0), Array(N * N).fill(0)], // shots[p] — выстрелы игрока p по полю соперника
    turn: Math.random() < 0.5 ? 0 : 1,
    last: null,                           // { by, i, res: 'miss' | 'hit' | 'sunk' }
    winner: null
  };
}

function move(room, p, m) {
  const g = room.g;
  if (p !== 0 && p !== 1) return;

  if (g.phase === 'place') {
    if (g.ready[p]) return;
    if (m.t === 'bs_shuffle') g.fleets[p] = randomFleet();
    else if (m.t === 'bs_place') {
      const ships = g.fleets[p], k = m.s;
      if (!Number.isInteger(k) || k < 0 || k >= ships.length || !Number.isInteger(m.r) || !Number.isInteger(m.c)) return;
      const s = { n: ships[k].n, r: m.r, c: m.c, v: !!m.v };
      if (!fits(ships, s, k)) return 'Сюда корабль не встанет';
      ships[k] = s;
    } else if (m.t === 'bs_ready') {
      if (!validFleet(g.fleets[p])) return 'Сюда корабль не встанет';
      g.ready[p] = true;
      if (g.ready[0] && g.ready[1]) g.phase = 'play';
    }
    return;
  }

  if (g.phase !== 'play' || m.t !== 'bs_shot' || g.turn !== p) return;
  const i = m.i, shots = g.shots[p], enemy = g.fleets[1 - p];
  if (!Number.isInteger(i) || i < 0 || i >= N * N || shots[i]) return;
  const k = shipAt(enemy, i);
  if (k < 0) {
    shots[i] = MISS;
    g.last = { by: p, i, res: 'miss' };
    g.turn = 1 - p;
    return;
  }
  shots[i] = HIT;
  const ship = enemy[k];
  if (!isSunk(ship, shots)) { g.last = { by: p, i, res: 'hit' }; return; }
  cellsOf(ship).forEach(c => neighbours(c).forEach(j => { if (!shots[j]) shots[j] = NEAR; }));
  g.last = { by: p, i, res: 'sunk', n: ship.n };
  if (enemy.every(s => isSunk(s, shots))) { g.winner = p; g.phase = 'done'; }
}

// Поле игрока owner глазами смотрящего: корабли видны владельцу, а сопернику — только потопленные (и все в конце)
function board(g, owner, reveal) {
  const shots = g.shots[1 - owner];
  const ships = g.fleets[owner];
  const sunk = ships.map(s => isSunk(s, shots));
  return {
    shots,
    ships: ships.map((s, k) => (reveal || sunk[k]) ? { n: s.n, r: s.r, c: s.c, v: s.v, sunk: sunk[k], k } : null).filter(Boolean),
    alive: ships.filter((s, k) => !sunk[k]).map(s => s.n)
  };
}

function view(room, seat) {
  const g = room.g, end = g.winner !== null;
  return {
    phase: g.phase,
    turn: g.turn,
    winner: g.winner,
    ready: g.ready,
    last: g.last,
    fleet: FLEET,
    boards: [board(g, 0, end || seat === 0), board(g, 1, end || seat === 1)]
  };
}

// Бот: добивает раненый корабль, иначе ищет по шахматной сетке
function bot(room, me) {
  const g = room.g;
  if (g.phase === 'place') return g.ready[me] ? null : { t: 'bs_ready' };
  if (g.phase !== 'play' || g.turn !== me) return null;
  const shots = g.shots[me], enemy = g.fleets[1 - me];
  const free = i => i >= 0 && i < N * N && !shots[i];
  // Раненые клетки — попадания в корабли, которые ещё не потоплены (бот знает только то, что видит игрок)
  const sunkCells = new Set();
  enemy.forEach(s => { if (isSunk(s, shots)) cellsOf(s).forEach(c => sunkCells.add(c)); });
  const wounded = [];
  for (let i = 0; i < N * N; i++) if (shots[i] === HIT && !sunkCells.has(i)) wounded.push(i);
  const any = arr => arr[(Math.random() * arr.length) | 0];

  if (wounded.length) {
    const rows = new Set(wounded.map(i => (i / N) | 0)), cols = new Set(wounded.map(i => i % N));
    let cand = [];
    if (wounded.length > 1 && rows.size === 1) {
      const r = [...rows][0], cs = wounded.map(i => i % N);
      cand = [Math.min(...cs) - 1, Math.max(...cs) + 1].filter(c => c >= 0 && c < N).map(c => r * N + c);
    } else if (wounded.length > 1 && cols.size === 1) {
      const c = [...cols][0], rs = wounded.map(i => (i / N) | 0);
      cand = [Math.min(...rs) - 1, Math.max(...rs) + 1].filter(r => r >= 0 && r < N).map(r => r * N + c);
    } else {
      wounded.forEach(i => {
        const r = (i / N) | 0, c = i % N;
        [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(([rr, cc]) => { if (rr >= 0 && rr < N && cc >= 0 && cc < N) cand.push(rr * N + cc); });
      });
    }
    cand = cand.filter(free);
    if (cand.length) return { t: 'bs_shot', i: any(cand) };
  }

  const open = [];
  for (let i = 0; i < N * N; i++) if (!shots[i]) open.push(i);
  if (!open.length) return null;
  // Самый короткий живой корабль задаёт шаг сетки; иногда бот стреляет наугад, чтобы его можно было обыграть
  const minLen = Math.min(...enemy.filter(s => !isSunk(s, shots)).map(s => s.n));
  const grid = minLen > 1 ? open.filter(i => (((i / N) | 0) + (i % N)) % 2 === 0) : open;
  return { t: 'bs_shot', i: any(grid.length && Math.random() < 0.75 ? grid : open) };
}

module.exports = {
  kind: 'bs', min: 2, max: 2, botDelay: 850, botReply: 750,
  create, move, view, bot,
  _: { N, FLEET, fits, randomFleet, validFleet, cellsOf, isSunk }
};
