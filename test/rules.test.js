'use strict';
// Правила игр и боты — без сервера
const { GAMES } = require('../src/games');
const R = require('../src/rooms');
const { check, done } = require('./lib');

const durak = GAMES.durak, chess = GAMES.chess;
const C = (r, s) => ({ r, s });
const room = (n, extra) => Object.assign({
  ids: ['a', 'b', 'c', 'd'].map((x, i) => (i < n ? x : null)),
  names: ['A', 'B', 'C', 'D'].map((x, i) => (i < n ? x : '')),
  score: [0, 0, 0, 0], kind: null, opts: {}, isBot: false
}, extra);
const dg = (o) => Object.assign({ deck: [], trump: 0, hands: [[], [], [], []], table: [], att: 0, def: 1, taking: false, passed: [], winners: [], fool: null, winner: null, transfer: false, beaten: true }, o);

// ---------- Дурак: «Бито» ждёт всех, кто может подкинуть ----------
{
  const r = room(3, { kind: 'durak' });
  r.g = dg({
    deck: [C(14, 0), C(13, 0), C(12, 0), C(11, 0), C(10, 0), C(9, 0)],
    hands: [[C(6, 1), C(7, 2)], [C(8, 1), C(12, 3), C(13, 3)], [C(6, 2), C(8, 3), C(10, 3)], []]
  });
  const g = r.g;
  check('durak: атака 6♥', durak.move(r, 0, { t: 'card', r: 6, s: 1 }) === undefined && g.table.length === 1);
  check('durak: защитник бьёт 8♥', durak.move(r, 1, { t: 'card', r: 8, s: 1 }) === undefined && g.table[0].d);
  check('durak: «Бито» нужно от атакующего и от того, кому есть что подкинуть', JSON.stringify(durak._.passersNeeded(r)) === '[0,2]', durak._.passersNeeded(r));
  durak.move(r, 0, { t: 'done' });
  check('durak: одного «Бито» атакующего мало', g.table.length === 1 && g.passed.includes(0));
  durak.move(r, 2, { t: 'card', r: 6, s: 2 });
  check('durak: подкинутая карта сбрасывает «Бито»', g.table.length === 2 && g.passed.length === 0);
  durak.move(r, 1, { t: 'take' });
  durak.move(r, 0, { t: 'done' });
  check('durak: ждём второго подкидывающего, пока защитник берёт', g.taking && g.table.length === 2);
  durak.move(r, 2, { t: 'done' });
  check('durak: кон закрыт после «Бито» всех', g.table.length === 0 && !g.taking && g.hands[1].length >= 5, g);
  check('durak: взявший пропускает ход', g.att === 2 && g.def === 0, { att: g.att, def: g.def });
}

// ---------- Дурак: до первого отбоя — не больше 5 карт ----------
{
  const r = room(2, { kind: 'durak' });
  r.g = dg({
    beaten: false,
    hands: [[C(6, 1), C(6, 2), C(6, 3), C(7, 1), C(7, 2), C(7, 3)], [C(7, 0), C(8, 1), C(8, 2), C(8, 3), C(9, 1), C(9, 2), C(10, 1)]]
  });
  const g = r.g;
  durak.move(r, 0, { t: 'card', r: 6, s: 1 });
  durak.move(r, 1, { t: 'card', r: 7, s: 0 }); // козырная семёрка: на столе ранги 6 и 7
  for (const [rk, s] of [[6, 2], [6, 3], [7, 1], [7, 2]]) durak.move(r, 0, { t: 'card', r: rk, s });
  const e = durak.move(r, 0, { t: 'card', r: 7, s: 3 });
  check('durak: шестая карта до первого отбоя запрещена', /5 карт/.test(e || '') && g.table.length === 5, e);
  check('durak: лимит в представлении = 5', durak.view(r, 0).limit === 5);
  r.g.beaten = true;
  check('durak: после первого отбоя лимит 6', durak.view(r, 0).limit === 6);
}

// ---------- Дурак: переводной ----------
{
  const r = room(3, { kind: 'durak' });
  r.g = dg({
    transfer: true,
    deck: [C(14, 2)],
    hands: [[C(6, 1), C(9, 2)], [C(6, 2), C(10, 3), C(11, 3)], [C(7, 3), C(8, 3), C(12, 1)], []]
  });
  const g = r.g;
  durak.move(r, 0, { t: 'card', r: 6, s: 1 });
  check('durak/перевод: защитник видит возможность перевода', durak.view(r, 1).canTransfer === true);
  check('durak/перевод: атакующий не может «переводить»', durak.move(r, 0, { t: 'transfer', r: 9, s: 2 }) === 'Перевести нельзя');
  check('durak/перевод: картой другого номинала нельзя', durak.move(r, 1, { t: 'transfer', r: 10, s: 3 }) === 'Перевести нельзя');
  check('durak/перевод: перевод шестёркой', durak.move(r, 1, { t: 'transfer', r: 6, s: 2 }) === undefined && g.table.length === 2);
  check('durak/перевод: роли сдвинулись', g.att === 1 && g.def === 2, { att: g.att, def: g.def });
  // seat 2 держит 3 карты, на столе 2 — перевести дальше нечем (нет шестёрки)
  check('durak/перевод: без подходящей карты перевод недоступен', durak.move(r, 2, { t: 'transfer', r: 7, s: 3 }) === 'Перевести нельзя');
  durak.move(r, 2, { t: 'card', r: 7, s: 3 }); // 7♣ бьёт 6♥? нет: другая масть и не козырь
  check('durak/перевод: некозырная карта другой масти не бьёт', g.table.every(x => !x.d));
  // перевод запрещён, если у следующего игрока карт меньше, чем станет на столе
  const r2 = room(2, { kind: 'durak' });
  r2.g = dg({ transfer: true, hands: [[C(6, 1), C(6, 3), C(10, 0)], [C(6, 2), C(9, 1)]] });
  durak.move(r2, 0, { t: 'card', r: 6, s: 1 });
  durak.move(r2, 0, { t: 'card', r: 6, s: 3 });
  check('durak/перевод: у соперника не хватит карт — нельзя', durak.move(r2, 1, { t: 'transfer', r: 6, s: 2 }) === 'У соперника недостаточно карт');
  // в подкидном перевода нет
  const r3 = room(2, { kind: 'durak' });
  r3.g = dg({ hands: [[C(6, 1), C(7, 1)], [C(6, 2), C(9, 1)]] });
  durak.move(r3, 0, { t: 'card', r: 6, s: 1 });
  check('durak/подкидной: перевод выключен', durak.move(r3, 1, { t: 'transfer', r: 6, s: 2 }) === 'Перевести нельзя' && !durak.view(r3, 1).canTransfer);
}

// ---------- Дурак: конец игры, сдача, зритель ----------
{
  const r = room(2, { kind: 'durak' });
  r.g = dg({ hands: [[C(7, 1)], [C(6, 2), C(9, 3)], [], []] });
  durak.move(r, 0, { t: 'card', r: 7, s: 1 });
  durak.move(r, 1, { t: 'take' });
  durak.move(r, 0, { t: 'done' });
  check('durak: победил 0, дурак 1', r.g.winner === 0 && r.g.fool === 1, r.g);
  const v = durak.view(r, -1);
  check('durak: зритель не видит чужих карт', v.hand.length === 0 && v.opps.length === 2);
  const r4 = room(3, { kind: 'durak' });
  r4.g = dg({ hands: [[C(7, 1)], [C(6, 2)], [C(8, 2)], []] });
  durak.resign(r4, 2);
  check('durak: сдавшийся — дурак', r4.g.fool === 2 && r4.g.winner === 0);
}

// ---------- Дурак: бот против бота доигрывает партию без ошибок ----------
for (const transfer of [false, true]) {
  for (const n of [2, 3, 4]) {
    let ok = 0, errors = [];
    for (let k = 0; k < 40; k++) {
      const r = room(n, { kind: 'durak' });
      r.g = durak.create(r, { transfer });
      let steps = 0;
      while (r.g.winner === null && steps < 3000) {
        steps++;
        let acted = false;
        for (const s of [r.g.def, r.g.att, 0, 1, 2, 3]) {
          if (!r.ids[s]) continue;
          const m = durak.bot(r, s);
          if (!m) continue;
          const e = durak.move(r, s, m);
          if (e) { errors.push(e + ' ' + JSON.stringify(m)); break; }
          acted = true;
          break;
        }
        if (!acted) break;
      }
      if (r.g.winner !== null) ok++;
    }
    check(`durak/бот: ${n} игрока, ${transfer ? 'переводной' : 'подкидной'} — 40 партий доиграны`, ok === 40 && !errors.length, { ok, errors: errors.slice(0, 3) });
  }
}

// ---------- Шахматы ----------
{
  const { insufficient } = chess._;
  const B = o => Object.assign(Array(64).fill(null), o);
  check('chess: K против K — ничья', insufficient(B({ 4: { t: 'k', c: 1 }, 60: { t: 'k', c: 0 } })));
  check('chess: K+R против K — не ничья', !insufficient(B({ 4: { t: 'k', c: 1 }, 60: { t: 'k', c: 0 }, 0: { t: 'r', c: 0 } })));

  const r = room(2, { kind: 'chess' });
  r.g = chess.create();
  r.g.b = B({ 60: { t: 'k', c: 0 }, 4: { t: 'k', c: 1 }, 52: { t: 'n', c: 1 } });
  r.g.castling = { wK: false, wQ: false, bK: false, bQ: false };
  chess.move(r, 0, { t: 'chess_move', from: 60, to: 52 });
  check('chess: взятие в K против K — ничья (material)', r.g.winner === -1 && r.g.draw === 'material');

  const r2 = room(2, { kind: 'chess' });
  r2.g = chess.create();
  const seq = [[62, 45], [6, 21], [45, 62], [21, 6], [62, 45], [6, 21], [45, 62], [21, 6]];
  seq.forEach(([f, t], i) => chess.move(r2, i % 2, { t: 'chess_move', from: f, to: t }));
  check('chess: троекратное повторение', r2.g.winner === -1 && r2.g.draw === 'repetition');

  // Превращение в коня
  const r3 = room(2, { kind: 'chess' });
  r3.g = chess.create();
  r3.g.b = B({ 60: { t: 'k', c: 0 }, 7: { t: 'k', c: 1 }, 8: { t: 'p', c: 0 }, 40: { t: 'p', c: 1 } });
  r3.g.castling = { wK: false, wQ: false, bK: false, bQ: false };
  chess.move(r3, 0, { t: 'chess_move', from: 8, to: 0, promo: 'n' });
  check('chess: превращение в выбранную фигуру', r3.g.b[0] && r3.g.b[0].t === 'n' && r3.g.b[0].c === 0, r3.g.b[0]);
  const r4 = room(2, { kind: 'chess' });
  r4.g = chess.create();
  r4.g.b = B({ 60: { t: 'k', c: 0 }, 7: { t: 'k', c: 1 }, 8: { t: 'p', c: 0 }, 40: { t: 'p', c: 1 } });
  r4.g.castling = { wK: false, wQ: false, bK: false, bQ: false };
  chess.move(r4, 0, { t: 'chess_move', from: 8, to: 0, promo: 'x' });
  check('chess: неизвестная фигура — ферзь', r4.g.b[0].t === 'q');

  // Ничья по согласию
  const r5 = room(2, { kind: 'chess' });
  r5.g = chess.create();
  chess.move(r5, 0, { t: 'draw_offer' });
  check('chess: предложение ничьей видно', chess.view(r5, 1).drawOffer === 0);
  chess.move(r5, 0, { t: 'draw_reply', v: true });
  check('chess: свою ничью принять нельзя', r5.g.winner === null);
  chess.move(r5, 1, { t: 'draw_reply', v: false });
  check('chess: отказ снимает предложение', r5.g.drawOffer === null && r5.g.winner === null);
  chess.move(r5, 1, { t: 'draw_offer' });
  chess.move(r5, 0, { t: 'chess_move', from: 52, to: 36 });
  check('chess: ход отклоняет предложение', r5.g.drawOffer === null);
  chess.move(r5, 1, { t: 'draw_offer' });
  chess.move(r5, 0, { t: 'draw_reply', v: true });
  check('chess: ничья по согласию', r5.g.winner === -1 && r5.g.draw === 'agreed');
}

// ---------- Шахматный бот ----------
{
  const r = room(2, { kind: 'chess', isBot: true });
  r.g = chess.create();
  // Мат в один ход за чёрных: ферзь h4 → e1? Даём простую позицию: чёрный ферзь бьёт незащищённого ферзя
  const B = o => Object.assign(Array(64).fill(null), o);
  r.g.b = B({ 60: { t: 'k', c: 0 }, 4: { t: 'k', c: 1 }, 35: { t: 'q', c: 0 }, 3: { t: 'q', c: 1 } });
  r.g.castling = { wK: false, wQ: false, bK: false, bQ: false };
  r.g.turn = 1;
  const m = chess.bot(r, 1);
  check('chess/бот: забирает незащищённого ферзя', m && m.from === 3 && m.to === 35, m);

  // Мат в один: белые Qh5xf7# в «детском мате»
  const r2 = room(2, { kind: 'chess' });
  r2.g = chess.create();
  [[52, 36], [12, 28], [61, 34], [1, 18], [59, 31], [6, 21]].forEach(([f, t], i) => chess.move(r2, i % 2, { t: 'chess_move', from: f, to: t }));
  const best = require('../src/bots/chess-ai').bestMove(r2.g, 0, { timeMs: 400, maxDepth: 3, noise: 0 });
  check('chess/бот: находит мат в один ход (Qxf7#)', best && best.from === 31 && best.to === 13, best);

  // Бот против бота: ходы всегда законные, партия идёт
  const r3 = room(2, { kind: 'chess', isBot: true });
  r3.g = chess.create();
  let illegal = 0, t0 = Date.now(), slow = 0;
  for (let i = 0; i < 60 && r3.g.winner === null; i++) {
    const s = r3.g.turn;
    const t1 = Date.now();
    const mv = chess.bot(r3, s);
    if (Date.now() - t1 > 400) slow++;
    if (chess.move(r3, s, mv)) illegal++;
  }
  check('chess/бот: 60 полуходов без незаконных ходов', illegal === 0, { illegal });
  check('chess/бот: укладывается во время', slow === 0, { slow, total: Date.now() - t0 });

  // Предложение ничьей: в равной позиции бот отказывается
  const r4 = room(2, { kind: 'chess', isBot: true });
  r4.g = chess.create();
  chess.move(r4, 0, { t: 'draw_offer' });
  const reply = chess.bot(r4, 1);
  check('chess/бот: в равной позиции отказывается от ничьей', reply && reply.t === 'draw_reply' && reply.v === false, reply);
}

// ---------- Мемори: бот ----------
{
  const memo = GAMES.memo;
  let finished = 0;
  for (let k = 0; k < 20; k++) {
    const r = room(2, { kind: 'memo' });
    r.g = memo.create();
    let steps = 0;
    while (r.g.winner === null && steps++ < 500) {
      if (r.g.closing) { memo.closePair(r); continue; }
      const s = r.g.turn;
      const m = memo.bot(r, s);
      if (!m) break;
      memo.move(r, s, m, { later: () => {} });
      if (r.g.closing) memo.closePair(r);
    }
    if (r.g.winner !== null) finished++;
  }
  check('memo/бот: 20 партий бот против бота доиграны', finished === 20, finished);
  const r = room(2, { kind: 'memo' });
  r.g = memo.create();
  const v = memo.view(r, 0);
  check('memo: закрытые карточки скрыты', v.cards.every(x => x === null));
}

// ---------- Wordies: бот ----------
{
  const wd = GAMES.wd;
  for (const lang of ['ru', 'en']) {
    const r = room(2, { kind: 'wd', isBot: true, lang });
    r.g = wd.create();
    wd.move(r, 0, { t: 'wsetter', who: 'other' });
    const set = wd.bot(r, 1);
    check(`wd/бот (${lang}): загадывает слово`, set && set.t === 'word' && wd.move(r, 1, set) === undefined && r.g.phase === 'guess', set);
  }
  // Бот отгадывает слово из словаря за 6 попыток в большинстве случаев
  let solved = 0;
  for (let k = 0; k < 30; k++) {
    const r = room(2, { kind: 'wd', isBot: true, lang: 'ru' });
    r.g = wd.create();
    wd.move(r, 0, { t: 'wsetter', who: 'me' });
    wd.move(r, 0, { t: 'word', w: ['кошка', 'гитара', 'ракета', 'берег', 'солнце'][k % 5] });
    for (let i = 0; i < 6 && r.g.winner === null; i++) {
      const m = wd.bot(r, 1);
      const e = wd.move(r, 1, m);
      if (e) { check('wd/бот: догадка принята', false, { e, m }); break; }
    }
    if (r.g.winner === 1) solved++;
  }
  check('wd/бот: обычно отгадывает словарное слово', solved >= 20, solved);
  // Фраза с пробелом — догадки правильной длины
  const r = room(2, { kind: 'wd', isBot: true, lang: 'ru' });
  r.g = wd.create();
  wd.move(r, 0, { t: 'wsetter', who: 'me' });
  wd.move(r, 0, { t: 'word', w: 'белый медведь' });
  let bad = 0;
  for (let i = 0; i < 6 && r.g.winner === null; i++) if (wd.move(r, 1, wd.bot(r, 1))) bad++;
  check('wd/бот: фразы — догадки допустимой длины', bad === 0 && r.g.guesses.length > 0, bad);
}

// ---------- Морской бой ----------
{
  const bs = GAMES.bs, { fits, randomFleet, validFleet, cellsOf } = bs._;
  let bad = 0;
  for (let i = 0; i < 500; i++) if (!validFleet(randomFleet())) bad++;
  check('bs: случайная расстановка всегда правильная', bad === 0, bad);
  const touching = [{ n: 4, r: 0, c: 0, v: false }, { n: 1, r: 1, c: 4, v: false }];
  check('bs: корабли, касающиеся углом, не проходят проверку', !fits([touching[0]], touching[1]));
  check('bs: корабль за краем поля не встаёт', !fits([], { n: 4, r: 0, c: 7, v: false }) && !fits([], { n: 3, r: 8, c: 0, v: true }));
  check('bs: через клетку от другого корабля — можно', fits([touching[0]], { n: 1, r: 0, c: 5, v: false }));

  // Известная расстановка: все корабли в чётных строках, у каждого своя
  const fleet = () => [
    { n: 4, r: 0, c: 0, v: false }, { n: 3, r: 0, c: 5, v: false }, { n: 3, r: 2, c: 0, v: false }, { n: 2, r: 2, c: 4, v: false },
    { n: 2, r: 2, c: 7, v: false }, { n: 2, r: 4, c: 0, v: false }, { n: 1, r: 4, c: 3, v: false }, { n: 1, r: 4, c: 5, v: false },
    { n: 1, r: 4, c: 7, v: false }, { n: 1, r: 4, c: 9, v: false }
  ];
  check('bs: тестовая расстановка правильная', validFleet(fleet()));
  const r = room(2, { kind: 'bs' });
  r.g = bs.create(r);
  const g = r.g;
  g.fleets = [fleet(), fleet()];
  check('bs: стрелять до расстановки нельзя', bs.move(r, 0, { t: 'bs_shot', i: 0 }) === undefined && g.shots[0].every(x => x === 0));
  check('bs: передвинуть корабль впритык к другому нельзя', bs.move(r, 0, { t: 'bs_place', s: 9, r: 1, c: 0, v: false }) === 'Сюда корабль не встанет');
  check('bs: передвинуть корабль в свободное место можно', bs.move(r, 0, { t: 'bs_place', s: 9, r: 9, c: 9, v: true }) === undefined && g.fleets[0][9].r === 9);
  check('bs: повернуть четырёхпалубный у края нельзя', bs.move(r, 0, { t: 'bs_place', s: 0, r: 7, c: 0, v: true }) === 'Сюда корабль не встанет');
  const before = JSON.stringify(g.fleets[1]);
  bs.move(r, 1, { t: 'bs_shuffle' });
  check('bs: «Случайно» даёт новую правильную расстановку', validFleet(g.fleets[1]) && JSON.stringify(g.fleets[1]) !== before);
  g.fleets[1] = fleet();
  bs.move(r, 0, { t: 'bs_ready' });
  check('bs: после «В бой!» расстановку не поменять', g.ready[0] && bs.move(r, 0, { t: 'bs_shuffle' }) === undefined && g.fleets[0][9].r === 9);
  const v1 = bs.view(r, 1);
  check('bs: чужие корабли не видны', v1.boards[0].ships.length === 0 && v1.boards[1].ships.length === 10);
  bs.move(r, 1, { t: 'bs_ready' });
  check('bs: оба готовы — бой', g.phase === 'play');

  g.turn = 0;
  bs.move(r, 0, { t: 'bs_shot', i: 99 });
  check('bs: промах передаёт ход', g.shots[0][99] === 1 && g.turn === 1 && g.last.res === 'miss');
  check('bs: не в свой ход стрелять нельзя', bs.move(r, 0, { t: 'bs_shot', i: 0 }) === undefined && g.shots[0][0] === 0);
  bs.move(r, 1, { t: 'bs_shot', i: 40 }); // двухпалубный в клетках (4,0)–(4,1)
  check('bs: попадание оставляет ход', g.turn === 1 && g.last.res === 'hit' && g.shots[1][40] === 2);
  bs.move(r, 1, { t: 'bs_shot', i: 41 });
  check('bs: потопленный корабль обводится промахами', g.last.res === 'sunk' && g.shots[1][30] === 3 && g.shots[1][52] === 3 && g.shots[1][42] === 3);
  check('bs: потопленный корабль виден сопернику', bs.view(r, 1).boards[0].ships.some(s => s.sunk && s.r === 4 && s.c === 0));
  check('bs: по отмеченной клетке второй раз не выстрелить', bs.move(r, 1, { t: 'bs_shot', i: 42 }) === undefined && g.turn === 1 && g.shots[1][42] === 3);

  // Добиваем весь флот игрока 0
  for (const s of g.fleets[0]) for (const i of cellsOf(s)) { g.turn = 1; if (!g.shots[1][i]) bs.move(r, 1, { t: 'bs_shot', i }); }
  check('bs: весь флот потоплен — победа', g.winner === 1 && g.phase === 'done');
  check('bs: в конце видны все корабли', bs.view(r, 1).boards[0].ships.length === 10 && bs.view(r, 0).boards[1].ships.length === 10);

  // Бот против бота: всегда доигрывает без отклонённых ходов
  let rejected = 0, unfinished = 0, shots = 0;
  for (let t = 0; t < 60; t++) {
    const rr = room(2, { kind: 'bs', isBot: true });
    rr.g = bs.create(rr);
    for (let k = 0; k < 400 && rr.g.winner === null; k++) {
      for (const p of [0, 1]) {
        const m = bs.bot(rr, p);
        if (m && bs.move(rr, p, m)) rejected++;
      }
    }
    if (rr.g.winner === null) unfinished++;
    else shots += rr.g.shots[rr.g.winner].filter(x => x === 1 || x === 2).length;
  }
  check('bs/бот: ходы всегда допустимы', rejected === 0, rejected);
  check('bs/бот: партия всегда доигрывается', unfinished === 0, unfinished);
  check('bs/бот: стреляет заметно лучше случайного', shots / 60 < 75, shots / 60);
}

// ---------- Язык: автоопределение (public/js/lang.js) ----------
{
  const vm = require('vm');
  const src = require('fs').readFileSync(require('path').join(__dirname, '../public/js/lang.js'), 'utf8');
  const load = (langs, stored, zone) => {
    const store = Object.assign({}, stored);
    const html = { lang: '', className: '', setAttribute() {} };
    const ctx = {
      navigator: { languages: langs, language: langs[0] || '' },
      localStorage: { getItem: k => (k in store ? store[k] : null) },
      document: { documentElement: html },
      Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone || 'UTC' }) }) },
      setTimeout: () => 0
    };
    ctx.window = ctx;
    vm.runInNewContext(src, ctx);
    return { L: ctx.TwopLang, html };
  };
  check('lang: русский браузер → ru', load(['ru-RU', 'ru']).L.current() === 'ru');
  check('lang: английский браузер → en', load(['en-US', 'en']).L.current() === 'en');
  check('lang: немецкий браузер → en', load(['de-DE', 'de']).L.current() === 'en');
  check('lang: немецкий, но с русским в списке → ru', load(['de-DE', 'ru']).L.current() === 'ru');
  check('lang: казахский → ru', load(['kk-KZ']).L.current() === 'ru');
  check('lang: украинский с английским в списке → en', load(['uk-UA', 'en']).L.current() === 'en');
  check('lang: незнакомый язык, но пояс Москвы → ru', load(['fr-FR'], {}, 'Europe/Moscow').L.current() === 'ru');
  check('lang: незнакомый язык и пояс Токио → en', load(['ja-JP'], {}, 'Asia/Tokyo').L.current() === 'en');
  check('lang: ручной выбор сильнее браузера', load(['ru-RU'], { twop_prefs: JSON.stringify({ v: 2, lang: 'en' }) }).L.current() === 'en');
  check('lang: «Авто» в настройках', load(['en-US'], { twop_prefs: JSON.stringify({ v: 2, lang: 'auto' }) }).L.pref() === 'auto');
  // Старые настройки (до v2): язык, совпадающий с тогдашним значением по умолчанию, считается не выбранным
  check('lang: старое сохранённое значение по умолчанию → авто', load(['de-DE'], { twop_prefs: JSON.stringify({ lang: 'ru' }) }).L.pref() === 'auto');
  check('lang: старый явный выбор сохраняется', load(['ru-RU'], { twop_prefs: JSON.stringify({ lang: 'en' }) }).L.pref() === 'en');
  check('lang: язык ставится на <html> до отрисовки', load(['en-GB']).html.lang === 'en');
}

// ---------- Комнаты: какие игры можно начать ----------
{
  const startError = R._.startError;
  check('rooms: в комнате с ботом шахматы можно', startError({ ids: ['a', 'bot_ai', null, null], isBot: true }, 'chess') === null);
  check('rooms: в комнате с ботом Мемори и Wordies можно', startError({ ids: ['a', 'bot_ai', null, null], isBot: true }, 'memo') === null && startError({ ids: ['a', 'bot_ai', null, null], isBot: true }, 'wd') === null);
  check('rooms: в комнате с ботом «Поход» нельзя', !!startError({ ids: ['a', 'bot_ai', null, null], isBot: true }, 'pk'));
  check('rooms: в комнате с ботом морской бой можно, вчетвером — нельзя', startError({ ids: ['a', 'bot_ai', null, null], isBot: true }, 'bs') === null && !!startError({ ids: ['a', 'b', 'c', 'd'] }, 'bs'));
  const r3 = { ids: ['a', 'b', 'c', null] };
  check('rooms: втроём Дурак можно, крестики-нолики нельзя', startError(r3, 'durak') === null && !!startError(r3, 'ttt'));
  check('rooms: неизвестная игра', !!startError(r3, 'poker'));
}

done();
