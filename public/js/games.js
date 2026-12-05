'use strict';
// Отрисовка игр. Каждая функция получает представление игры g (см. сервер, view) и возвращает HTML.
// S — состояние комнаты (app.js). S.me < 0 — зритель.

const M = o => `data-m='${JSON.stringify(o)}'`;
const red = s => s === 1 || s === 2;
const RANKS = { ru: { 11: 'В', 12: 'Д', 13: 'К', 14: 'Т' }, en: { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } };
const rk = r => RANKS[lang][r] || String(r);
const initial = n => esc((String(n || '?').trim()[0] || '?').toUpperCase());
const avatar = (name, seat, cls) => `<span class="avatar ${cls || ''} s${seat >= 0 ? seat : 'x'}">${initial(name)}</span>`;

// Анимации появления: элемент анимируется только при первом показе (ключи прошлого кадра — в P)
let P = new Set(), cur = new Set();
const an = (key, cls) => { cur.add(key); return P.has(key) ? '' : ' ' + cls; };

const pname = i => (S && S.isBot && i === 1) ? T('botName') : ((S && S.names[i]) || '');
const isSpec = () => !!(S && S.me < 0);
// Текст обёрнут в span: иначе flex-зазор встаёт между <b> и остальным текстом («Отбейтесь , переведите…»)
const statusLine = (html, mine) => `<div class="status-line${mine ? ' mine' : ''}"><span>${html}</span></div>`;
const turnLine = (g, my, whose) => {
  if (g.winner !== null) return statusLine(T('gameOver'));
  if (isSpec()) return statusLine(tr('Ходит ', 'Turn: ') + `<b>${esc(pname(whose))}</b>`);
  return statusLine(my ? `<b>${T('yourTurn')}</b>` : T('oppTurn') + '…', my);
};
const specBanner = () => isSpec() ? `<div class="spec-pill">${icon('eye')}<span>${T('spectating')}</span></div>` : '';

// ======================= Дурак =======================
function cardHtml(c, cls, attrs, style) {
  return `<div class="card${red(c.s) ? ' red' : ''} ${cls || ''}" ${attrs || ''}${style ? ` style="${style}"` : ''}>` +
    `<span class="cr"><b>${rk(c.r)}</b>${suitSvg(c.s)}</span>${suitSvg(c.s, 'big')}</div>`;
}
const backHtml = (cls, style, label) => `<div class="card back ${cls || ''}"${style ? ` style="${style}"` : ''}>${label ? `<em>${label}</em>` : ''}</div>`;
const durakBeats = (a, c, trump) => (c.s === a.s && c.r > a.r) || (c.s === trump && a.s !== trump);

// Что можно сделать картой c (для подсветки и для клика)
function durakCardInfo(g, c) {
  const me = S.me, trump = g.trump;
  const open = g.table.filter(x => !x.d);
  const res = { beat: false, transfer: false, attack: false };
  if (g.winner !== null || me < 0 || !g.hand.some(h => h.r === c.r && h.s === c.s)) return res;
  if (me === g.def) {
    res.beat = !g.taking && open.some(x => durakBeats(x.a, c, trump));
    res.transfer = !!g.canTransfer && g.table.length > 0 && c.r === g.table[0].a.r;
    return res;
  }
  const defOpp = g.opps.filter(o => o.seat === g.def)[0];
  const defCount = defOpp ? defOpp.count : 0;
  const room = g.table.length < g.limit && open.length < defCount;
  if (!room) return res;
  if (!g.table.length) res.attack = me === g.att;
  else res.attack = g.table.some(x => x.a.r === c.r || (x.d && x.d.r === c.r));
  return res;
}

function durak(g) {
  const me = S.me, spec = me < 0, trump = g.trump;
  const isAtt = me === g.att, isDef = me === g.def;
  const open = g.table.filter(x => !x.d);
  const allBeaten = g.table.length > 0 && !open.length;
  const passed = g.passed || [];
  const defName = esc(pname(g.def)), attName = esc(pname(g.att));
  let st = '', btn = null, act = null, mine = false;

  if (g.winner !== null) st = T('gameOver');
  else if (spec) st = `${attName} ${icon('sword', 'inline')} ${defName}`;
  else if (isDef) {
    if (g.taking) st = tr('Вы берёте карты', 'You are taking the cards');
    else if (!g.table.length) st = tr('Ждём атаку…', 'Waiting for the attack…');
    else if (open.length) {
      mine = true;
      st = g.canTransfer ? tr('<b>Отбейтесь</b>, переведите или возьмите', '<b>Beat</b>, transfer or take') : tr('<b>Отбейтесь</b> или возьмите', '<b>Beat</b> the cards or take');
      btn = tr('Беру', 'Take'); act = 'take';
    } else st = tr('Отбились! Ждём «Бито»…', 'Defended! Waiting…');
  } else if (passed.indexOf(me) >= 0 && g.table.length) {
    st = tr('Вы сказали «Бито». Ждём остальных…', 'You passed. Waiting for others…');
  } else if (g.taking) {
    mine = true;
    st = tr(`${defName} берёт — подкиньте ещё`, `${defName} takes — add more`);
    btn = tr('Готово', 'Done'); act = 'done';
  } else if (!g.table.length) {
    mine = isAtt;
    st = isAtt ? tr('<b>Ваш ход</b> — атакуйте', '<b>Your turn</b> — attack') : tr(`Атакует ${attName}`, `${attName} attacks`);
  } else if (allBeaten) {
    mine = true;
    st = tr('Отбито. Подкиньте или «Бито»', 'Beaten. Add more or pass');
    btn = tr('Бито', 'Pass'); act = 'done';
  } else {
    st = isAtt ? tr(`Ждём, пока ${defName} отобьётся`, `Waiting for ${defName}`) : tr(`Атака на ${defName}`, `Attack on ${defName}`);
  }

  // Соперники
  const showFan = !spec && g.opps.length === 1;
  const opps = g.opps.map(op => {
    const role = op.done ? `<span class="role done">${icon('trophy')}</span>`
      : passed.indexOf(op.seat) >= 0 && g.table.length ? `<span class="role">${tr('бито', 'pass')}</span>`
      : op.seat === g.att ? `<span class="role att">${icon('sword')}</span>`
      : op.seat === g.def ? `<span class="role def">${icon('shield')}</span>` : '';
    return `<div class="opp${op.seat === g.att || op.seat === g.def ? ' active' : ''}">${avatar(op.name, op.seat, 'sm')}<span class="opp-name">${esc(S.isBot && op.seat === 1 ? T('botName') : op.name)}</span><span class="opp-count">${op.count}</span>${role}</div>`;
  }).join('');
  const fan = showFan ? `<div class="fan">${Array.from({ length: Math.min(g.opp, 14) }, (_, i) => backHtml('mini' + an('o' + i, 'dealo'), `animation-delay:${i * 40}ms`)).join('')}</div>` : '';

  // Стол
  const pairs = g.table.map(x => `<div class="pair">${cardHtml(x.a, an('a' + x.a.r + x.a.s, 'pop'))}${x.d ? cardHtml(x.d, 'def' + an('d' + x.d.r + x.d.s, 'pop')) : ''}</div>`).join('');
  const deckLabel = g.deck ? String(g.deck) : '';
  const deck = `<div class="deck">${g.tc ? cardHtml(g.tc, 'trump-card') : ''}${g.deck > 1 ? backHtml('top', '', deckLabel) : ''}</div>`;
  const info = `<div class="trump-pill${red(trump) ? ' red' : ''}">${suitSvg(trump)}<span>${g.deck ? tr(`в колоде ${g.deck}`, `${g.deck} left`) : tr('колода пуста', 'deck empty')}</span></div>`;
  const variant = `<div class="variant-pill">${g.transfer ? tr('Переводной', 'Transfer') : tr('Подкидной', 'Classic')}<span>${g.table.length}/${g.limit}</span></div>`;

  // Рука
  const key = c => (c.s === trump ? 20 : 0) + c.r + c.s / 10;
  const myTurn = mine && g.winner === null;
  const hand = g.hand.slice().sort((a, b) => key(a) - key(b)).map((c, i) => {
    const inf = durakCardInfo(g, c);
    const can = inf.beat || inf.transfer || inf.attack;
    return cardHtml(c, (can ? 'ok' : 'no') + (inf.transfer ? ' transferable' : '') + an('h' + c.r + c.s, 'deal'), can ? `data-card="${c.r}-${c.s}"` : '', `animation-delay:${i * 40}ms`);
  }).join('');

  return `<div class="durak">
    ${specBanner()}
    <div class="opps${showFan ? ' duo' : ''}">${opps}${fan}</div>
    <div class="felt">
      <div class="deck-area">${deck}${info}${variant}</div>
      <div class="table${g.table.length > 3 ? ' many' : ''}">${pairs || `<span class="table-empty">${tr('Стол пуст', 'Table is empty')}</span>`}</div>
    </div>
    <div class="actionbar">${statusLine(st, myTurn)}${btn ? `<button class="btn primary" ${M({ t: act })}>${btn}</button>` : ''}</div>
    ${spec ? '' : `<div class="hand${myTurn ? ' turn' : ''}">${hand}</div>`}
  </div>`;
}

// ======================= Шахматы =======================
// Обе стороны — «заполненные» глифы, цвет задаёт CSS. U+FE0E просит текстовое начертание:
// без него ♟ на iOS/Android/Windows рисовалась цветным эмодзи
const CHESS_GLYPHS = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const chessGlyph = t => (CHESS_GLYPHS[t] || '') + '︎';
const pieceHtml = (t, c) => `<span class="pc ${c === 0 ? 'w' : 'b'}">${chessGlyph(t)}</span>`;
const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const DRAW_REASON = {
  ru: { stalemate: 'пат', material: 'недостаточно материала', fifty: 'правило 50 ходов', repetition: 'троекратное повторение', agreed: 'по соглашению' },
  en: { stalemate: 'stalemate', material: 'insufficient material', fifty: '50-move rule', repetition: 'threefold repetition', agreed: 'by agreement' }
};
let chessSelected = null;

function chess(g) {
  const me = S.me, spec = me < 0;
  const my = !spec && g.turn === me && g.winner === null;
  const legal = g.legalMoves || [];
  if (chessSelected !== null && !legal.some(m => m.from === chessSelected)) chessSelected = null;
  const dests = chessSelected !== null ? legal.filter(m => m.from === chessSelected).map(m => m.to) : [];
  let kingSq = -1;
  for (let i = 0; i < 64; i++) if (g.b[i] && g.b[i].c === g.turn && g.b[i].t === 'k') { kingSq = i; break; }

  const flip = me === 1;
  const order = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  let squares = '';
  for (const r of order) {
    for (const c of order) {
      const i = r * 8 + c, p = g.b[i];
      let cls = 'sq ' + ((r + c) % 2 ? 'dark' : 'light');
      if (chessSelected === i) cls += ' sel';
      if (g.last && (g.last.from === i || g.last.to === i)) cls += ' last';
      if (g.inCheck && kingSq === i) cls += ' check';
      if (dests.indexOf(i) >= 0) {
        const sp = g.b[chessSelected];
        cls += (p || (sp && sp.t === 'p' && i % 8 !== chessSelected % 8)) ? ' cap' : ' mv';
      }
      if (my && p && p.c === me) cls += ' own';
      const fileLbl = r === order[7] ? `<i class="cf">${'abcdefgh'[c]}</i>` : '';
      const rankLbl = c === order[0] ? `<i class="cn">${8 - r}</i>` : '';
      squares += `<button class="${cls}" data-sq="${i}">${rankLbl}${fileLbl}${p ? pieceHtml(p.t, p.c) : ''}</button>`;
    }
  }

  const caps = side => (g.captured[side] || []).slice().sort((a, b) => PIECE_VAL[b] - PIECE_VAL[a]).map(t => pieceHtml(t, 1 - side)).join('');
  const mat = side => (g.captured[side] || []).reduce((s, t) => s + PIECE_VAL[t], 0);
  const adv = side => { const d = mat(side) - mat(1 - side); return d > 0 ? `<em>+${d}</em>` : ''; };
  const plate = side => {
    const nm = pname(side) || (side === 0 ? tr('Белые', 'White') : tr('Чёрные', 'Black'));
    const active = g.winner === null && g.turn === side;
    return `<div class="plate${active ? ' turn' : ''}">${avatar(nm, side, 'sm')}<span class="plate-name"><b>${esc(nm)}</b><small>${side === 0 ? tr('белые', 'white') : tr('чёрные', 'black')}</small></span><span class="caps">${caps(side)}${adv(side)}</span></div>`;
  };
  const top = flip ? 0 : 1, bottom = flip ? 1 : 0;

  let status;
  if (g.winner !== null) {
    status = g.winner === -1 ? statusLine(T('draw') + (g.draw ? ' — ' + DRAW_REASON[lang][g.draw] : ''))
      : statusLine(g.resigned !== null && g.resigned !== undefined ? T('gameOver') : tr('Мат', 'Checkmate'));
  } else {
    const check = g.inCheck ? ` <span class="check-tag">${tr('Шах', 'Check')}</span>` : '';
    status = spec ? statusLine(tr(`Ходят ${g.turn === 0 ? 'белые' : 'чёрные'}`, `${g.turn === 0 ? 'White' : 'Black'} to move`) + check)
      : statusLine((my ? `<b>${T('yourTurn')}</b>` : T('oppTurn') + '…') + check, my);
  }

  let offer = '';
  if (g.winner === null && g.drawOffer !== null && g.drawOffer !== undefined) {
    if (!spec && g.drawOffer !== me) {
      offer = `<div class="offer glass">${icon('half')}<span>${T('drawOfferFrom', esc(pname(g.drawOffer)))}</span><button class="btn primary sm" ${M({ t: 'draw_reply', v: true })}>${T('accept')}</button><button class="btn glass sm" ${M({ t: 'draw_reply', v: false })}>${T('decline')}</button></div>`;
    } else if (g.drawOffer === me) {
      offer = `<div class="offer glass">${icon('hourglass')}<span>${T('drawOffered')}</span></div>`;
    }
  }
  const actions = !spec && g.winner === null
    ? `<div class="game-actions"><button class="btn sm" data-ui="offerDraw" ${g.drawOffer !== null && g.drawOffer !== undefined ? 'disabled' : ''}>${icon('half')}<span>${tr('Ничья', 'Draw')}</span></button><button class="btn sm" data-ui="resign">${icon('flag')}<span>${T('resign')}</span></button></div>`
    : '';

  return `<div class="chess">
    ${specBanner()}
    ${status}
    <div class="chess-wrap">
      ${plate(top)}
      <div class="chess-board${flip ? ' flipped' : ''}">${squares}</div>
      ${plate(bottom)}
    </div>
    ${offer}${actions}
  </div>`;
}

// ======================= Крестики-нолики =======================
const MARK = [
  '<svg viewBox="0 0 100 100" class="mark x"><path d="M28 28 72 72M72 28 28 72"/></svg>',
  '<svg viewBox="0 0 100 100" class="mark o"><circle cx="50" cy="50" r="25"/></svg>'
];
function ttt(g) {
  const me = S.me, my = me >= 0 && g.turn === me && g.winner === null;
  const cells = g.b.map((v, i) => `<button class="cell p${v}${g.line && g.line.indexOf(i) >= 0 ? ' win' : ''}${v >= 0 ? an('x' + i, 'draw-in') : ''}" ${v < 0 && my ? M({ t: 'cell', i }) : ''} aria-label="${i + 1}">${v < 0 ? '' : MARK[v]}</button>`).join('');
  const you = me >= 0 ? `<span class="you-are">${tr('вы', 'you')} <span class="mini-mark p${me}">${MARK[me]}</span></span>` : '';
  return `<div class="center-col">${specBanner()}<div class="row center gap8">${turnLine(g, my, g.turn)}${you}</div><div class="ttt">${cells}</div></div>`;
}

// ======================= 4 в ряд =======================
function c4(g) {
  const me = S.me, my = me >= 0 && g.turn === me && g.winner === null;
  let cols = '';
  for (let c = 0; c < 7; c++) {
    let d = '';
    for (let r = 0; r < 6; r++) {
      const i = r * 7 + c, v = g.b[i];
      d += `<i class="hole"><i class="disc p${v}${g.line && g.line.indexOf(i) >= 0 ? ' win' : ''}${v >= 0 ? an('d' + i, 'drop') : ''}" style="--r:${r}"></i></i>`;
    }
    cols += `<div class="c4col${my && g.b[c] === -1 ? ' can' : ''}" ${my ? M({ t: 'col', c }) : ''}>${d}</div>`;
  }
  const you = me >= 0 ? `<span class="you-are">${tr('ваш цвет', 'you')} <i class="disc sm p${me}"></i></span>` : '';
  return `<div class="center-col">${specBanner()}<div class="row center gap8">${turnLine(g, my, g.turn)}${you}</div><div class="c4">${cols}</div></div>`;
}

// ======================= Камень, ножницы, бумага =======================
const RPS = ['r_rock', 'r_paper', 'r_scissors'];
const RPS_NAMES = { ru: ['Камень', 'Бумага', 'Ножницы'], en: ['Rock', 'Paper', 'Scissors'] };
function rps(g) {
  const me = S.me, spec = me < 0, a = spec ? 0 : me, b = spec ? 1 : 1 - me;
  const l = g.last, can = !spec && g.mine === null && g.winner === null;
  const pips = n => [0, 1, 2].map(i => `<i class="pip${i < n ? ' on' : ''}"></i>`).join('');
  const score = `<div class="rps-score"><div>${avatar(pname(a), a, 'sm')}<span class="pips">${pips(g.wins[a])}</span></div><span class="vs">vs</span><div><span class="pips">${pips(g.wins[b])}</span>${avatar(pname(b), b, 'sm')}</div></div>`;
  let reveal = '';
  if (l) {
    const res = l.w < 0 ? T('draw') : spec ? esc(pname(l.w)) : l.w === me ? tr('Раунд ваш', 'Round won') : tr('Раунд соперника', 'Round lost');
    reveal = `<div class="reveal${an('rv' + g.round, ' pop')}"><span class="hand-ico${l.w === a ? ' won' : ''}">${icon(RPS[l.p[a]])}</span><em>${res}</em><span class="hand-ico${l.w === b ? ' won' : ''}">${icon(RPS[l.p[b]])}</span></div>`;
  }
  const hint = g.winner !== null ? '' : spec ? tr('Игроки выбирают…', 'Players are choosing…')
    : g.mine !== null ? tr('Ждём соперника…', 'Waiting for the opponent…')
    : g.opp ? tr('Соперник уже выбрал', 'Opponent has chosen') : tr('Ваш выбор', 'Your choice');
  const btns = spec ? '' : `<div class="rps">${RPS.map((ic, v) => `<button class="rps-btn${g.mine === v ? ' sel' : ''}" ${can ? M({ t: 'rps', v }) : 'disabled'}>${icon(ic)}<small>${RPS_NAMES[lang][v]}</small></button>`).join('')}</div>`;
  return `<div class="center-col">${specBanner()}${score}${reveal}${hint ? statusLine(hint, can) : ''}${btns}<p class="hint">${tr('До трёх побед', 'First to three wins')}</p></div>`;
}

// ======================= Мемори =======================
const MEMO_COLORS = { sun: '#ffb340', moon: '#8e8cff', star: '#ffd43b', bolt: '#ff8a3d', leaf: '#4cd471', drop: '#4aa8ff', heart: '#ff5a6e', gem: '#3fd6d0' };
function memo(g) {
  const me = S.me, spec = me < 0, a = spec ? 0 : me, b = spec ? 1 : 1 - me;
  const my = !spec && g.turn === me && g.winner === null;
  const cards = g.cards.map((v, i) => {
    const owner = g.matched[i], opened = g.opened.indexOf(i) >= 0;
    const cls = owner >= 0 ? `found s${owner}` : opened ? 'open' + an('f' + i + '-' + g.opened.length, ' flip') : 'closed';
    const click = owner < 0 && !opened && my && g.opened.length < 2 && !g.closing ? M({ t: 'flip', i }) : '';
    return `<button class="memo-card ${cls}" ${click} ${v ? `style="--mc:${MEMO_COLORS[v] || 'currentColor'}"` : ''}>${v ? icon('m_' + v) : ''}</button>`;
  }).join('');
  const score = `<div class="memo-score"><span class="ms s${a}">${avatar(pname(a), a, 'sm')}<b>${g.scores[a]}</b></span><span class="ms s${b}"><b>${g.scores[b]}</b>${avatar(pname(b), b, 'sm')}</span></div>`;
  return `<div class="center-col">${specBanner()}${turnLine(g, my, g.turn)}${score}<div class="memo-grid">${cards}</div><p class="hint">${tr('Совпала пара — ходите ещё раз', 'Found a pair? Go again')}</p></div>`;
}

// ======================= Wordies =======================
function wd(g) {
  const me = S.me, spec = me < 0, o = spec ? 1 : 1 - me, nm = i => esc(pname(i)), setter = !spec && g.setter === me;
  const form = (id, act, ph, btn, hint) => `<div class="frm"><input id="${id}" maxlength="15" placeholder="${ph}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn primary" data-f="${act}" data-in="${id}">${btn}</button></div>${hint ? `<p class="hint">${hint}</p>` : ''}`;

  if (g.phase === 'who') {
    if (spec) return `<div class="center-col">${specBanner()}${statusLine(tr('Игроки решают, кто загадывает', 'Players are deciding who sets the word'))}</div>`;
    return `<div class="center-col narrow"><div class="game-icon big" style="--tint:${GAME_TINT.wd}">${icon('g_wd')}</div><h2 class="game-h">Wordies</h2>
      <p class="muted center">${tr('Один загадывает слово или фразу, второй отгадывает за 6 попыток', 'One sets a word or phrase, the other guesses it in 6 tries')}</p>
      <div class="stack"><button class="btn primary block" ${M({ t: 'wsetter', who: 'me' })}>${tr('Я загадываю', 'I’ll set the word')}</button>
      <button class="btn glass block" ${M({ t: 'wsetter', who: 'other' })}>${tr(`Загадывает ${nm(o)}`, `${nm(o)} sets it`)}</button></div></div>`;
  }
  if (g.phase === 'set') {
    if (setter) return `<div class="center-col narrow">${statusLine(tr('<b>Загадайте слово или фразу</b>', '<b>Set a word or phrase</b>'), true)}${form('wIn', 'word', tr('например: белый медведь', 'e.g. golden eagle'), tr('Готово', 'Done'), tr('3–15 символов, только буквы и пробелы', '3–15 characters, letters and spaces'))}</div>`;
    return `<div class="center-col">${specBanner()}${statusLine(tr(`${nm(g.setter)} загадывает слово…`, `${nm(g.setter)} is setting a word…`))}</div>`;
  }

  const n = g.pat.length, letters = g.pat.replace(/ /g, '').length;
  const row = (r, i) => '<div class="wrow">' + g.pat.split('').map((ch, j) => ch === ' ' ? '<i class="wgap"></i>'
    : `<i class="wc${r ? ' ' + ['x', 'y', 'g'][r.r[j]] + an('w' + i, ' flip') : ''}"${r ? ` style="animation-delay:${j * 70}ms"` : ''}>${r ? esc(r.w[j]) : ''}</i>`).join('') + '</div>';
  const best = {};
  g.guesses.forEach(x => x.w.split('').forEach((ch, j) => { if (ch !== ' ' && x.r[j] > (ch in best ? best[ch] : -1)) best[ch] = x.r[j]; }));
  const keys = Object.keys(best).sort().map(ch => `<i class="${['x', 'y', 'g'][best[ch]]}">${esc(ch)}</i>`).join('');
  const info = g.phase === 'done' ? `${tr('Слово', 'Word')}: <b>${esc(g.word)}</b>`
    : setter || (spec && g.word) ? `${tr('Ваше слово', 'Your word')}: <b>${esc(g.word)}</b>`
    : `${tr('Букв', 'Letters')}: <b>${letters}</b>`;
  const left = 6 - g.guesses.length;
  const ctl = g.phase !== 'guess' ? '' : setter || spec ? statusLine(tr(`${nm(spec ? 1 - g.setter : o)} угадывает · осталось ${left}`, `${nm(spec ? 1 - g.setter : o)} is guessing · ${left} left`))
    : form('gIn', 'guess', tr(`Ваш вариант (${letters} букв)`, `Your guess (${letters} letters)`), tr('Проверить', 'Check'), tr(`Осталось попыток: ${left}`, `Tries left: ${left}`));
  return `<div class="center-col wd" style="--n:${n}">${specBanner()}${statusLine(info)}<div class="wgrid">${Array.from({ length: 6 }, (_, i) => row(g.guesses[i], i)).join('')}</div><div class="keys">${keys}</div>${ctl}</div>`;
}

// ======================= Я иду в поход =======================
let pkTarget = null;
function pk(g) {
  const me = S.me, spec = me < 0, nm = i => esc(pname(i)), q = s => `«${esc(s)}»`;
  const active = S.peers.map((on, i) => on ? i : null).filter(x => x !== null);
  const others = active.filter(i => i !== me);
  const many = active.length > 2;
  const form = (id, act, ph, btn) => `<div class="frm"><input id="${id}" maxlength="40" placeholder="${ph}" autocomplete="off"><button class="btn primary" data-f="${act}" data-in="${id}">${btn}</button></div>`;
  const title = `<p class="pk-title">${tr('Я иду в поход и беру с собой…', 'I’m going camping and I’m taking…')}</p>`;

  if (g.phase === 'prep') {
    // Коротко о правилах прямо на экране подготовки: игра непривычная, а категорию нужно придумать сейчас
    const how = `<div class="pk-how panel glass"><ol>
      <li>${tr('Придумайте тайную категорию — правило, по которому вы берёте вещи в поход.', 'Invent a secret category — your rule for what can come camping.')}</li>
      <li>${tr('По очереди называйте предметы. Тот, у кого спросили, отвечает «Берёт» или «Не берёт».', 'Take turns naming items. The player you ask answers “Can come” or “Can’t”.')}</li>
      <li>${tr('Кто первым угадает чужую категорию, тот и победил.', 'The first to guess someone’s category wins.')}</li>
    </ol><button class="btn ghost sm" data-guide="pk">${icon('help')}<span>${tr('Подробные правила', 'Full rules')}</span></button></div>`;
    const list = `<div class="players compact">${active.map(i => `<div class="player">${avatar(pname(i), i, 'sm')}<span class="pname">${nm(i)}${i === me ? ` <small>(${T('you').toLowerCase()})</small>` : ''}</span><span class="tag ${g.ready[i] ? 'ok' : ''}">${g.ready[i] ? tr('готов', 'ready') : tr('думает…', 'thinking…')}</span></div>`).join('')}</div>`;
    if (spec) return `<div class="center-col narrow">${specBanner()}${title}${how}${list}</div>`;
    if (g.ready[me]) return `<div class="center-col narrow">${title}${statusLine(tr('Ваша категория: ', 'Your category: ') + `<b>${q(g.mine)}</b>`)}${list}${how}</div>`;
    return `<div class="center-col narrow">${title}${form('cIn', 'cat', tr('Придумайте категорию', 'Think of a category'), tr('Готово', 'Done'))}
      <p class="hint">${tr('Например: всё красное · на букву К · съедобное. Соперники узнают её только в конце.', 'E.g. red things · starts with K · edible. Others see it only at the end.')}</p>${list}${how}</div>`;
  }

  const log = g.log.map(e => {
    const to = e.target !== undefined && e.target !== null ? ` → <b>${nm(e.target)}</b>` : '';
    let t;
    if (e.k === 'item') t = `${to}: ${q(e.txt)}`;
    else if (e.k === 'ans') t = e.v ? tr('Берёт в поход', 'You can come') : tr('Не берёт в поход', 'You can’t come');
    else if (e.k === 'guess') t = `${to} · ${tr('категория', 'category')} ${q(e.txt)}?`;
    else t = e.v ? tr('Верно!', 'Correct!') : tr('Неверно', 'Wrong');
    const cls = e.k === 'ans' || e.k === 'ver' ? (e.v ? ' yes' : ' no') : '';
    return `<div class="msg${e.by === me ? ' mine' : ''}${cls}"><b>${nm(e.by)}</b><span>${t}</span></div>`;
  }).join('') || `<p class="hint center">${tr(`Первым ходит ${nm(g.turn)}`, `${nm(g.turn)} goes first`)}</p>`;

  const myTurn = g.turn === me;
  const target = g.target !== undefined && g.target !== null ? g.target : others[0];
  const amTarget = target === me;
  const mine = !spec ? `<div class="chip">${tr('Ваша категория', 'Your category')}: <b>${q(g.mine)}</b></div>` : '';
  let act = '';
  if (g.phase === 'done') {
    act = `<h3>${tr('Категории', 'Categories')}</h3>` + active.map(i => `<div class="reveal-line">${avatar(pname(i), i, 'sm')}<span>${nm(i)}</span><b>${q(g.cats ? g.cats[i] : '')}</b></div>`).join('');
  } else if (g.step === 'item') {
    if (myTurn) {
      if (pkTarget === null || others.indexOf(pkTarget) < 0) pkTarget = others[0];
      const targets = many ? `<div class="seg small">${others.map(op => `<button class="${pkTarget === op ? 'on' : ''}" data-pktarget="${op}">${nm(op)}</button>`).join('')}</div>` : '';
      act = `<h3>${tr('Что вы берёте с собой?', 'What are you taking?')}</h3>${targets}${form('iIn', 'item', tr('Предмет', 'Item'), tr('Спросить', 'Ask'))}`;
    } else act = `<p class="muted">${tr(`${nm(g.turn)} выбирает предмет…`, `${nm(g.turn)} is picking an item…`)}</p>`;
  } else if (g.step === 'judge') {
    act = amTarget ? `<h3>${nm(g.turn)} ${tr('берёт', 'takes')} ${q(g.item)}</h3><div class="row"><button class="btn primary grow" ${M({ t: 'judge', v: true })}>${tr('Берёт', 'Can come')}</button><button class="btn glass grow" ${M({ t: 'judge', v: false })}>${tr('Не берёт', 'Can’t')}</button></div>`
      : `<p class="muted">${tr(`Ждём ответа ${nm(target)}…`, `Waiting for ${nm(target)}…`)}</p>`;
  } else if (g.step === 'decide') {
    const verdict = g.ans ? tr('Можно!', 'Allowed!') : tr('Нельзя', 'Not allowed');
    act = myTurn ? `<h3>${verdict} <small class="muted">${q(g.item)}</small></h3><div class="row"><button class="btn primary grow" ${M({ t: 'try' })}>${tr('Угадать категорию', 'Guess the category')}</button><button class="btn glass grow" ${M({ t: 'skip' })}>${tr('Дальше', 'Skip')}</button></div>`
      : `<p class="muted">${tr(`${nm(g.turn)} решает, угадывать ли…`, `${nm(g.turn)} is deciding…`)}</p>`;
  } else if (g.step === 'guess') {
    act = myTurn ? `<h3>${tr(`Какая категория у ${nm(target)}?`, `What is ${nm(target)}’s category?`)}</h3>${form('gIn', 'pguess', tr('Ваш вариант', 'Your guess'), tr('Отправить', 'Send'))}`
      : `<p class="muted">${tr(`${nm(g.turn)} пишет догадку…`, `${nm(g.turn)} is guessing…`)}</p>`;
  } else {
    act = amTarget ? `<h3>${nm(g.turn)}: ${q(g.guess)}?</h3><div class="row"><button class="btn primary grow" ${M({ t: 'verify', v: true })}>${tr('Верно', 'Correct')}</button><button class="btn glass grow" ${M({ t: 'verify', v: false })}>${tr('Неверно', 'Wrong')}</button></div>`
      : `<p class="muted">${tr(`Ждём ответа ${nm(target)}…`, `Waiting for ${nm(target)}…`)}</p>`;
  }
  const giveup = g.phase === 'play' && !spec ? `<button class="btn ghost sm" ${M({ t: 'giveup' })}>${icon('flag')}<span>${tr('Закончить и раскрыть категории', 'End & reveal categories')}</span></button>` : '';
  return `<div class="pk">${specBanner()}${mine}<div class="log" id="chat">${log}</div><div class="act panel glass">${act}</div>${giveup}</div>`;
}

// ======================= Морской бой =======================
// В русской традиции столбцы подписывают «А–К» без «Й»
const BS_COLS = { ru: 'АБВГДЕЖЗИК', en: 'ABCDEFGHIJ' };
let bsSel = null; // корабль, выбранный при расстановке (индекс во флоте)

const bsCellsOf = s => Array.from({ length: s.n }, (_, k) => (s.r + (s.v ? k : 0)) * 10 + s.c + (s.v ? 0 : k));
// Та же проверка, что на сервере: корабль на поле и не касается других даже углом
function bsFits(ships, s, skip) {
  const er = s.r + (s.v ? s.n - 1 : 0), ec = s.c + (s.v ? 0 : s.n - 1);
  if (s.r < 0 || s.c < 0 || er > 9 || ec > 9) return false;
  return ships.every(o => o.k === skip || er < o.r - 1 || s.r > o.r + (o.v ? o.n - 1 : 0) + 1 || ec < o.c - 1 || s.c > o.c + (o.v ? 0 : o.n - 1) + 1);
}
const bsCoord = i => BS_COLS[lang][i % 10] + ((i / 10 | 0) + 1);

// Поле 10×10 с подписями. o: { id, shoot — можно стрелять, place — расстановка, last — клетка последнего выстрела }
function bsGrid(b, o) {
  const shipOf = Array(100).fill(null);
  b.ships.forEach(s => bsCellsOf(s).forEach((i, k) => { shipOf[i] = { s, k }; }));
  let h = '<i class="bl"></i>' + BS_COLS[lang].split('').map(ch => `<i class="bl">${ch}</i>`).join('');
  for (let r = 0; r < 10; r++) {
    h += `<i class="bl">${r + 1}</i>`;
    for (let c = 0; c < 10; c++) {
      const i = r * 10 + c, sh = b.shots[i], x = shipOf[i];
      let cls = 'bc';
      if (x) cls += ` ship ${x.s.v ? 'sv' : 'sh'}${x.k === 0 ? ' s0' : ''}${x.k === x.s.n - 1 ? ' s1' : ''}${x.s.sunk ? ' sunk' : ''}${o.place && x.s.k === bsSel ? ' sel' : ''}`;
      if (sh) cls += [' ', ' miss', ' hit', ' near'][sh] + an('b' + o.id + '-' + i, sh === 3 ? 'fade' : 'boom');
      if (o.last === i) cls += ' last';
      const label = bsCoord(i);
      if (o.shoot && !sh) h += `<button class="${cls} can" ${M({ t: 'bs_shot', i })} aria-label="${label}"></button>`;
      else if (o.place) h += `<button class="${cls}" ${x ? `data-bss="${x.s.k}"` : `data-bsc="${i}"`} aria-label="${label}"></button>`;
      else h += `<i class="${cls}"></i>`;
    }
  }
  return `<div class="bs-board glass${o.small ? ' small' : ''}${o.shoot ? ' aim' : ''}">${h}</div>`;
}

// Оставшиеся корабли: полоска на каждый, потопленные погашены
function bsFleet(fleet, alive) {
  const left = {};
  alive.forEach(n => { left[n] = (left[n] || 0) + 1; });
  return `<div class="bs-fleet">${fleet.map(n => {
    const ok = left[n] > 0;
    if (ok) left[n]--;
    return `<i class="fs${ok ? '' : ' dead'}">${'<b></b>'.repeat(n)}</i>`;
  }).join('')}</div>`;
}

function bs(g) {
  const me = S.me, spec = me < 0, nm = i => esc(pname(i));
  const meS = spec ? 0 : me, opp = 1 - meS;
  const lastOn = owner => g.last && g.last.by === 1 - owner ? g.last.i : null;

  if (g.phase === 'place') {
    if (spec) {
      return `<div class="center-col">${specBanner()}${statusLine(tr('Игроки расставляют корабли…', 'Players are placing their ships…'))}</div>`;
    }
    const mine = g.boards[me], ready = g.ready[me], oppReady = g.ready[opp];
    const oppTag = `<div class="player bs-opp">${avatar(pname(opp), opp, 'sm')}<span class="pname">${nm(opp)}</span><span class="tag ${oppReady ? 'ok' : ''}">${oppReady ? tr('готов', 'ready') : tr('расставляет…', 'placing…')}</span></div>`;
    if (ready) {
      return `<div class="center-col bs">${statusLine(tr(`Флот готов. Ждём, пока ${nm(opp)} расставит корабли…`, `Fleet ready. Waiting for ${nm(opp)}…`))}${bsGrid(mine, { id: 'm' })}${oppTag}</div>`;
    }
    if (bsSel !== null && !mine.ships.some(s => s.k === bsSel)) bsSel = null;
    return `<div class="center-col bs">
      ${statusLine(tr('<b>Расставьте корабли</b>', '<b>Place your ships</b>'), true)}
      ${bsGrid(mine, { id: 'm', place: true })}
      <p class="hint center">${bsSel === null ? tr('Нажмите на корабль, а потом на клетку, куда его передвинуть', 'Tap a ship, then tap where to move it') : tr('Нажмите на клетку, чтобы передвинуть корабль, или на сам корабль, чтобы повернуть', 'Tap a cell to move the ship, or the ship itself to rotate it')}</p>
      <div class="row center gap8">
        <button class="btn glass sm" data-ui="bsRotate" ${bsSel === null ? 'disabled' : ''}>${icon('rotate')}<span>${tr('Повернуть', 'Rotate')}</span></button>
        <button class="btn glass sm" ${M({ t: 'bs_shuffle' })}>${icon('shuffle')}<span>${tr('Случайно', 'Shuffle')}</span></button>
      </div>
      <button class="btn primary" ${M({ t: 'bs_ready' })}>${icon('check')}<span>${tr('В бой!', 'Ready!')}</span></button>
      ${oppTag}
    </div>`;
  }

  // Бой
  const my = !spec && g.phase === 'play' && g.turn === me && g.winner === null;
  const l = g.last;
  let st;
  if (g.winner !== null) st = T('gameOver');
  else if (spec) {
    st = tr('Стреляет ', 'Firing: ') + `<b>${nm(g.turn)}</b>`;
    if (l) st += ` · ${bsCoord(l.i)} ${l.res === 'miss' ? tr('мимо', 'miss') : l.res === 'hit' ? tr('попадание', 'hit') : tr('потоплен', 'sunk')}`;
  } else if (my) {
    if (l && l.by === me && l.res === 'hit') st = tr(`<b>Попадание!</b> Стреляйте ещё`, `<b>Hit!</b> Fire again`);
    else if (l && l.by === me && l.res === 'sunk') st = tr(`<b>Корабль потоплен!</b> Стреляйте ещё`, `<b>Ship sunk!</b> Fire again`);
    else st = (l ? tr('Соперник промахнулся. ', 'Opponent missed. ') : '') + tr('<b>Ваш выстрел</b>', '<b>Your shot</b>');
  } else {
    if (l && l.by === me) st = tr(`${bsCoord(l.i)} — мимо. Стреляет ${nm(opp)}…`, `${bsCoord(l.i)} — miss. ${nm(opp)} is firing…`);
    else if (l && l.res === 'hit') st = tr(`Попадание по вашему кораблю — ${nm(opp)} стреляет ещё…`, `Your ship is hit — ${nm(opp)} fires again…`);
    else if (l && l.res === 'sunk') st = tr(`Ваш корабль потоплен — ${nm(opp)} стреляет ещё…`, `Your ship is sunk — ${nm(opp)} fires again…`);
    else st = tr(`Первым стреляет ${nm(opp)}…`, `${nm(opp)} fires first…`);
  }

  const enemy = g.boards[opp], mine = g.boards[meS];
  const cap = (seat, text, b) => `<div class="bs-cap"><div class="bs-head">${avatar(pname(seat), seat, 'sm')}<span>${text}</span></div>${bsFleet(g.fleet, b.alive)}</div>`;
  const big = `<div class="bs-main">${cap(opp, nm(opp), enemy)}${bsGrid(enemy, { id: 'e', shoot: my, last: lastOn(opp) })}</div>`;
  const small = `<div class="bs-side">${cap(meS, spec ? nm(meS) : tr('Ваш флот', 'Your fleet'), mine)}${bsGrid(mine, { id: 'm', small: !spec, last: lastOn(meS) })}</div>`;
  return `<div class="center-col bs">${specBanner()}${statusLine(st, my)}<div class="bs-play${spec ? ' even' : ''}">${big}${small}</div></div>`;
}

// ======================= Портреты =======================
const cv = document.createElement('canvas');
cv.width = cv.height = 600;
cv.id = 'cv';
const cx = cv.getContext('2d');
const pen = { col: '#111318', sz: 6, tool: 'pen' };
let undo = [], drawing = false, lastPt = null, myImg = null;

function cvClear() {
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, 600, 600);
  undo = [];
  myImg = null;
}
cvClear();

const cpos = e => {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left) * 600 / r.width, (e.clientY - r.top) * 600 / r.height];
};
function strokeLine() {
  cx.lineCap = cx.lineJoin = 'round';
  cx.lineWidth = pen.tool === 'eraser' ? pen.sz * 3 : pen.sz;
  cx.strokeStyle = pen.tool === 'eraser' ? '#ffffff' : pen.col;
  cx.stroke();
}
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  undo.push(cx.getImageData(0, 0, 600, 600));
  if (undo.length > 15) undo.shift();
  drawing = true;
  lastPt = cpos(e);
  cx.beginPath();
  cx.moveTo(lastPt[0], lastPt[1]);
  cx.lineTo(lastPt[0] + 0.01, lastPt[1]);
  strokeLine();
});
cv.addEventListener('pointermove', e => {
  if (!drawing) return;
  const p = cpos(e);
  cx.beginPath();
  cx.moveTo(lastPt[0], lastPt[1]);
  cx.lineTo(p[0], p[1]);
  strokeLine();
  lastPt = p;
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cv.addEventListener(t, e => {
  if (e.type === 'pointerleave' && !drawing) return;
  drawing = false;
  lastPt = null;
}));
cv.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

const PALETTE = ['#111318', '#5b6cff', '#3b9bff', '#19c3b0', '#34c759', '#ffcc00', '#ff9500', '#ff3b30', '#ff4fa3', '#8b5a2b', '#9aa0ad'];
function pt(g) {
  const me = S.me, spec = me < 0, o = spec ? 1 : 1 - me, nm = i => esc(pname(i));
  const theme = g.themes ? g.themes[lang] : g.theme;
  if (g.phase === 'mode') {
    if (spec) return `<div class="center-col">${specBanner()}${statusLine(tr('Игроки выбирают режим', 'Players are choosing a mode'))}</div>`;
    return `<div class="center-col narrow"><div class="game-icon big" style="--tint:${GAME_TINT.pt}">${icon('g_pt')}</div><h2 class="game-h">${I18N[lang].games.pt[0]}</h2>
      <p class="muted center">${tr('Не соревнование: рисуем и смотрим, что получилось', 'Not a contest: draw and compare')}</p>
      <div class="stack"><button class="btn glass xl block" ${M({ t: 'pmode', mode: 'each' })}>${icon('users')}<span class="btn-txt"><b>${tr('Нарисовать друг друга', 'Draw each other')}</b><small>${tr('в случайном стиле: аниме, киберпанк…', 'in a random style: anime, cyberpunk…')}</small></span></button>
      <button class="btn glass xl block" ${M({ t: 'pmode', mode: 'topic' })}>${icon('sparkle')}<span class="btn-txt"><b>${tr('Одна тема на двоих', 'One topic for both')}</b><small>${tr('например, «космический кот»', 'e.g. “space cat”')}</small></span></button></div></div>`;
  }
  if (g.phase === 'done') {
    const pics = g.imgs.map((img, i) => img ? `<figure class="pic panel glass"><img src="${img}" alt=""><figcaption>${g.mode === 'each' ? tr(`Портрет ${nm(1 - i)} от ${nm(i)}`, `${nm(1 - i)} by ${nm(i)}`) : tr(`Рисунок ${nm(i)}`, `By ${nm(i)}`)}</figcaption><a class="btn glass sm" href="${img}" download="portrait-${i + 1}.jpg">${icon('download')}<span>${tr('Сохранить', 'Save')}</span></a></figure>` : '').join('');
    const again = spec ? '' : `<div class="row center"><button class="btn primary" ${M({ t: 'again' })}>${icon('refresh')}<span>${T('rematch')}</span></button><button class="btn glass" ${M({ t: 'menu' })}>${icon('grid')}<span>${T('otherGame')}</span></button></div>`;
    return `<div class="center-col">${statusLine((g.mode === 'each' ? tr('Стиль', 'Style') : tr('Тема', 'Topic')) + `: <b>${esc(theme)}</b>`)}<div class="pics">${pics}</div>${again}</div>`;
  }
  const task = g.mode === 'each' ? tr(`Нарисуйте <b>${nm(o)}</b> в стиле «<b>${esc(theme)}</b>»`, `Draw <b>${nm(o)}</b> in <b>${esc(theme)}</b> style`) : tr(`Нарисуйте: «<b>${esc(theme)}</b>»`, `Draw: <b>${esc(theme)}</b>`);
  if (spec) return `<div class="center-col">${specBanner()}${statusLine(task)}</div>`;
  if (g.done[me] || myImg) {
    return `<div class="center-col">${statusLine(task)}${myImg ? `<img class="pv card" src="${myImg}" alt="">` : ''}${statusLine(tr(`Готово! Ждём, пока ${nm(o)} закончит…`, `Done! Waiting for ${nm(o)}…`))}</div>`;
  }
  return `<div class="center-col pt">${statusLine(task, true)}<div id="cvHost" class="cv-host"></div>
    <div class="tools">${PALETTE.map(c => `<button class="sw${pen.tool === 'pen' && pen.col === c ? ' on' : ''}" style="background:${c}" data-col="${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="tools">${[3, 6, 12].map(z => `<button class="tool${pen.sz === z && pen.tool === 'pen' ? ' on' : ''}" data-sz="${z}"><i class="dotsz" style="width:${z + 3}px;height:${z + 3}px"></i></button>`).join('')}
      <button class="tool${pen.tool === 'eraser' ? ' on' : ''}" data-tool="eraser" aria-label="${tr('Ластик', 'Eraser')}">${icon('eraser')}</button>
      <button class="tool" data-ui="pundo" aria-label="${tr('Отменить', 'Undo')}">${icon('undo')}</button>
      <button class="tool" data-ui="pclear" aria-label="${tr('Очистить', 'Clear')}">${icon('trash')}</button></div>
    <button data-ui="psubmit" class="btn primary">${icon('check')}<span>${tr('Готово', 'Done')}</span></button></div>`;
}

const RENDER = { durak, chess, ttt, c4, rps, memo, wd, bs, pk, pt };
