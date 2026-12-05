'use strict';
// «Я иду в поход…» (2–4 игрока) и «Портреты» (рисуем друг друга)
const { txt, activeSeats, nextSeat, pick } = require('../util');

// ---------- Поход ----------
// Журнал целиком уходит в каждом обновлении состояния — ограничиваем его длину
function pkLog(g, e) {
  g.log.push(e);
  if (g.log.length > 200) g.log.shift();
}

const pk = {
  kind: 'pk', min: 2, max: 4,
  create(room) {
    const first = activeSeats(room)[0] || 0;
    return { phase: 'prep', cats: [null, null, null, null], log: [], turn: first, target: nextSeat(room, first), step: 'item', item: null, ans: null, guess: null, winner: null };
  },
  move(room, p, m) {
    const g = room.g;
    const t = txt(m.w, 40);
    if (m.t === 'giveup' && g.phase === 'play') { g.phase = 'done'; g.winner = -1; return; }

    if (g.phase === 'prep') {
      if (m.t === 'cat' && g.cats[p] === null) {
        if (!t) return 'Введите категорию';
        g.cats[p] = t;
        if (room.ids.every((id, i) => !id || g.cats[i] !== null)) {
          g.phase = 'play';
          g.turn = activeSeats(room)[0] || 0;
          g.target = nextSeat(room, g.turn);
          g.step = 'item';
        }
      }
      return;
    }
    if (g.phase !== 'play') return;
    const mine = p === g.turn;
    const many = room.ids.filter(Boolean).length > 2;

    if (g.step === 'item' && mine && m.t === 'item') {
      if (!t) return 'Введите предмет';
      const target = many && Number.isInteger(m.target) && room.ids[m.target] && m.target !== p ? m.target : nextSeat(room, p);
      g.target = target;
      g.item = t;
      pkLog(g, { k: 'item', by: p, target, txt: t });
      g.step = 'judge';
    } else if (g.step === 'judge' && p === g.target && m.t === 'judge') {
      g.ans = !!m.v;
      pkLog(g, { k: 'ans', by: p, target: g.target, v: g.ans });
      g.step = 'decide';
    } else if (g.step === 'decide' && mine && m.t === 'skip') {
      g.turn = nextSeat(room, p);
      g.target = nextSeat(room, g.turn);
      g.step = 'item';
      g.item = g.ans = null;
    } else if (g.step === 'decide' && mine && m.t === 'try') {
      g.step = 'guess';
    } else if (g.step === 'guess' && mine && m.t === 'pguess') {
      if (!t) return 'Введите догадку';
      g.guess = t;
      pkLog(g, { k: 'guess', by: p, target: g.target, txt: t });
      g.step = 'verify';
    } else if (g.step === 'verify' && p === g.target && m.t === 'verify') {
      pkLog(g, { k: 'ver', by: p, target: g.target, v: !!m.v });
      if (m.v) { g.winner = g.turn; g.phase = 'done'; }
      else {
        g.turn = nextSeat(room, g.turn);
        g.target = nextSeat(room, g.turn);
        g.step = 'item';
        g.item = g.ans = g.guess = null;
      }
    }
  },
  view(room, p) {
    const g = room.g;
    const peers = room.ids.map(Boolean);
    return {
      phase: g.phase,
      ready: g.cats.map((c, i) => peers[i] ? c !== null : null),
      mine: p >= 0 ? g.cats[p] : null,
      cats: g.winner !== null ? g.cats : null,
      log: g.log, turn: g.turn, target: g.target, step: g.step,
      item: g.item, ans: g.ans, guess: g.guess, winner: g.winner, peers
    };
  }
};

// ---------- Портреты ----------
const STYLES = {
  ru: ['киберпанк', 'аниме', 'пиксель-арт', 'комикс', 'стимпанк', 'мультфильм 90-х', 'фэнтези', 'ретро 80-х', 'поп-арт', 'ужастик', 'супергерой', 'викинг', 'космонавт', 'пират', 'самурай', 'вестерн'],
  en: ['cyberpunk', 'anime', 'pixel art', 'comic book', 'steampunk', '90s cartoon', 'fantasy', '80s retro', 'pop art', 'horror', 'superhero', 'viking', 'astronaut', 'pirate', 'samurai', 'western']
};
const TOPICS = {
  ru: ['бурундук', 'Президент', 'робот-повар', 'дракон', 'космический кот', 'ёжик в тумане', 'бабушка-супергерой', 'король пиццы', 'вампир-вегетарианец', 'сонный волшебник', 'ниндзя-официант', 'пингвин-директор'],
  en: ['chipmunk', 'the President', 'robot chef', 'dragon', 'space cat', 'hedgehog in the fog', 'superhero granny', 'pizza king', 'vegetarian vampire', 'sleepy wizard', 'ninja waiter', 'penguin CEO']
};
const JPEG_RE = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/; // «/9j/» — так в base64 начинается любой JPEG (байты FF D8 FF)
// Рисунок 600×600 в JPEG весит 30–300 КБ; потолок с большим запасом. Клиент сам пережимает, если вышло больше
const IMG_MAX = 1e6;
// Все рисунки во всех комнатах вместе — не больше IMG_BUDGET_MB (по умолчанию 200 МБ): память сервера не забить
const IMG_TOTAL = (Number(process.env.IMG_BUDGET_MB) > 0 ? Number(process.env.IMG_BUDGET_MB) : 200) * 1e6;

const pt = {
  kind: 'pt', min: 2, max: 2, noResign: true,
  sharedView: true, // view не зависит от места: сервер сериализует рисунки один раз на всю комнату
  create: () => ({ phase: 'mode', mode: null, theme: null, themeIdx: 0, imgs: [null, null, null, null], winner: null }),
  move(room, p, m, ctx) {
    const g = room.g;
    if (g.phase === 'mode' && m.t === 'pmode' && (m.mode === 'each' || m.mode === 'topic')) {
      const L = m.mode === 'each' ? STYLES : TOPICS;
      g.mode = m.mode;
      g.themeIdx = (Math.random() * L.ru.length) | 0;
      g.theme = L.ru[g.themeIdx];
      g.phase = 'draw';
    } else if (g.phase === 'draw' && m.t === 'pimg' && g.imgs[p] === null) {
      if (typeof m.img !== 'string' || m.img.length > IMG_MAX || !JPEG_RE.test(m.img)) return 'Рисунок не принят';
      if (ctx && ctx.imageBytes && ctx.imageBytes() + m.img.length > IMG_TOTAL) return 'Сервер временно перегружен';
      g.imgs[p] = m.img;
      if (room.ids.every((id, i) => !id || g.imgs[i] !== null)) { g.phase = 'done'; g.winner = -1; }
    }
  },
  view(room) {
    const g = room.g;
    const L = g.mode === 'each' ? STYLES : TOPICS;
    return {
      phase: g.phase, mode: g.mode, theme: g.theme,
      themes: g.mode ? { ru: L.ru[g.themeIdx], en: L.en[g.themeIdx] } : null,
      done: g.imgs.map(x => x !== null),
      imgs: g.phase === 'done' ? g.imgs : null,
      winner: g.winner
    };
  }
};

module.exports = { pk, pt, IMG_MAX, _: { pick } };
