'use strict';
// Комнаты: места игроков, переподключение, зрители, реванш, бот, быстрая игра.
const crypto = require('crypto');
const { GAMES, KINDS, BOT_KINDS } = require('./games');
const { clean, txt, randId, activeSeats, bucket } = require('./util');
const guard = require('./guard');

const BOT_ID = 'bot_ai';
const BOT_SEAT = 1;
const env = (k, d) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d);
const GRACE_MENU_MS = env('GRACE_MENU_MS', 60e3);   // столько держим место отключившегося игрока вне партии
const GRACE_GAME_MS = env('GRACE_GAME_MS', 180e3);  // …во время партии
const GRACE_BOT_MS = env('GRACE_BOT_MS', 120e3);    // …в игре с ботом
const MAX_ROOMS = env('MAX_ROOMS', 2500);
const MAX_SPECTATORS = 12;
const LANGS = ['ru', 'en'];

const rooms = new Map();
const mmQueue = []; // ждущие быстрой игры: [{ ws, token, name, time }]
const state = { dirty: false };
const TOO_FAST = 'Слишком часто, подождите немного';

const humans = room => room.ids.filter(id => id && id !== BOT_ID).length;
const gameActive = room => !!room.g && room.g.winner === null;
const players = room => room.ids.filter(Boolean).length;

// ---------- Отправка ----------
const sendTo = (ws, o) => { if (ws && ws.readyState === 1) ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
// c — машиночитаемый код ошибки для клиента (например, 'no_room' — вернуться в лобби)
const err = (ws, m, c) => sendTo(ws, c ? { t: 'err', m, c } : { t: 'err', m });
const everyone = room => room.ws.concat(room.specs.map(s => s.ws));
const notify = (room, o) => { const s = JSON.stringify(o); everyone(room).forEach(w => sendTo(w, s)); };

function gameView(room, seat) {
  if (!room.g) return null;
  const v = GAMES[room.kind].view(room, seat);
  if (room.g.resigned !== undefined) v.resigned = room.g.resigned;
  return v;
}

const view = (room, seat) => ({
  t: 'state',
  me: seat,
  spec: seat < 0,
  code: room.code,
  peers: room.ids.map(Boolean),
  on: room.ws.map((w, i) => (room.isBot && i === BOT_SEAT) || !!(w && w.readyState === 1)),
  names: room.names,
  score: room.score,
  kind: room.kind,
  opts: room.kind ? room.opts[room.kind] || null : null,
  gid: room.gid,
  isBot: !!room.isBot,
  inMenu: !!room.inMenu,
  rematch: room.rematch,
  specs: room.specs.map(s => s.name),
  g: gameView(room, seat)
});

// Разослать состояние комнаты. Получатель, у которого оно не изменилось, ничего не получает: иначе любое
// пустое сообщение одного игрока размножалось бы на всю комнату со зрителями (усиление трафика).
// Автору сообщения небольшое состояние приходит всегда — клиент по нему откатывает неудачный ход.
function push(room, actor) {
  if (!room) return;
  state.dirty = true;
  const G = room.kind && room.g ? GAMES[room.kind] : null;
  let gJson; // вид игры, общий для всех мест (sharedView, «Портреты» с рисунками), сериализуем один раз
  const ser = seat => {
    const v = view(room, seat);
    if (!G || !G.sharedView || !v.g) return JSON.stringify(v);
    if (gJson === undefined) gJson = JSON.stringify(v.g);
    v.g = 0; // поле g — последнее: подставляем готовую строку вместо 0
    return JSON.stringify(v).slice(0, -2) + gJson + '}';
  };
  const deliver = (w, s) => {
    if (w.lastState === s && !(w === actor && s.length < 65536)) return;
    w.lastState = s;
    w.send(s);
  };
  room.ws.forEach((w, seat) => { if (w && w.readyState === 1) deliver(w, ser(seat)); });
  const live = room.specs.filter(x => x.ws && x.ws.readyState === 1);
  if (live.length) {
    const s = ser(-1);
    live.forEach(x => deliver(x.ws, s));
  }
}

// ---------- Жизненный цикл комнаты ----------
// Код комнаты — криптографически случайный: по уже выданным кодам следующий не угадать
const genCode = () => {
  let c;
  do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); } while (rooms.has(c));
  return c;
};

function newRoom(extra) {
  return Object.assign({
    code: genCode(),
    ids: [null, null, null, null],
    names: ['', '', '', ''],
    ws: [null, null, null, null],
    kind: null,
    g: null,
    opts: {},
    score: [0, 0, 0, 0],
    gid: 0,
    chat: [],
    last: Date.now(),
    isBot: false,
    inMenu: false,
    lang: 'ru',
    rematch: [],
    specs: [],          // зрители: [{ id, name, ws }]
    drops: new Map(),   // id игрока → таймер освобождения места после отключения
    botTimer: null,
    acts: bucket(25, 8) // ходов и действий в секунду на всю комнату: защита от флуда
  }, extra);
}

function deleteRoom(room) {
  for (const t of room.drops.values()) clearTimeout(t);
  room.drops.clear();
  clearTimeout(room.botTimer);
  room.g = null;
  everyone(room).forEach(w => { if (w && w.room === room) { w.room = null; w.seat = -1; w.spec = false; } });
  if (rooms.get(room.code) === room) rooms.delete(room.code);
  state.dirty = true;
}

// Перед партией сдвигаем игроков на места 0..n-1: игры на двоих рассчитывают на места 0 и 1
function compactSeats(room) {
  if (room.g) return;
  const list = [];
  for (let i = 0; i < 4; i++) if (room.ids[i]) list.push({ id: room.ids[i], name: room.names[i], ws: room.ws[i], score: room.score[i] });
  for (let i = 0; i < 4; i++) {
    const x = list[i];
    room.ids[i] = x ? x.id : null;
    room.names[i] = x ? x.name : '';
    room.ws[i] = x ? x.ws : null;
    room.score[i] = x ? x.score : 0;
    if (x && x.ws) x.ws.seat = i;
  }
}

function toMenu(room) {
  clearTimeout(room.botTimer);
  room.kind = null;
  room.g = null;
  room.inMenu = true;
  room.rematch = [];
  compactSeats(room);
}

// Можно ли начать игру k в этой комнате (null — можно, иначе текст ошибки)
function startError(room, k) {
  if (!KINDS.includes(k)) return 'Неизвестная игра';
  const n = players(room);
  if (n < 2) return 'Нужно как минимум 2 игрока';
  if (room.isBot && !BOT_KINDS.includes(k)) return 'Этот режим доступен только для двоих игроков';
  if (n > GAMES[k].max) return 'Этот режим доступен только для 2 игроков';
  return null;
}

function start(room, k, opts) {
  clearTimeout(room.botTimer);
  room.g = null;
  compactSeats(room);
  room.kind = k;
  if (opts) room.opts[k] = opts;
  room.g = GAMES[k].create(room, room.opts[k] || {});
  room.gid++;
  room.inMenu = true;
  room.rematch = [];
  scheduleBot(room, 700);
}

// ---------- Ходы ----------
// Сколько памяти занимают рисунки «Портретов» во всех комнатах (общий лимит — в party.js)
function imageBytes() {
  let n = 0;
  for (const r of rooms.values()) if (r.kind === 'pt' && r.g && r.g.imgs) for (const x of r.g.imgs) if (x) n += x.length;
  return n;
}

// Ждёт ли сервер рисунок от этого соединения: только тогда принимаются крупные сообщения
function expectsImage(ws) {
  const room = ws.room;
  return !!(room && !ws.spec && ws.seat >= 0 && room.ws[ws.seat] === ws && rooms.get(room.code) === room &&
    room.kind === 'pt' && room.g && room.g.phase === 'draw' && room.g.imgs[ws.seat] === null);
}

function ctxFor(room) {
  return {
    imageBytes,
    // Отложенное действие игры (например, закрыть несовпавшую пару в Мемори)
    later(ms, fn) {
      const g = room.g;
      setTimeout(() => {
        if (room.g !== g || rooms.get(room.code) !== room) return;
        fn();
        push(room);
        scheduleBot(room);
      }, ms);
    }
  };
}

function resign(room, seat) {
  const G = GAMES[room.kind], g = room.g;
  if (G.noResign) return;
  const others = activeSeats(room).filter(s => s !== seat);
  if (G.resign) G.resign(room, seat);
  else if (others.length === 1) g.winner = others[0];
  else return;
  g.resigned = seat;
}

function applyMove(room, seat, m) {
  const g = room.g;
  if (!g || g.winner !== null) return;
  const e = m.t === 'resign' ? resign(room, seat) : GAMES[room.kind].move(room, seat, m, ctxFor(room));
  if (!e && g.winner !== null && g.winner >= 0 && room.g === g) room.score[g.winner]++;
  return e;
}

// Нагрузка от ботов: сколько миллисекунд они считали за последнюю секунду (с затуханием).
// Под нагрузкой (много партий с шахматным ботом разом) боты думают быстрее и мельче, а сервер не тормозит у всех
let botMs = 0, botAt = Date.now();
function botLoad(now) {
  botMs *= Math.exp(-(now - botAt) / 1000);
  botAt = now;
  return botMs;
}

function scheduleBot(room, delay) {
  if (!room.isBot || !gameActive(room) || !GAMES[room.kind].bot) return;
  const G = GAMES[room.kind];
  clearTimeout(room.botTimer);
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (rooms.get(room.code) !== room || !gameActive(room)) return;
    let m = null;
    const t0 = Date.now();
    try { m = G.bot(room, BOT_SEAT, { fast: botLoad(t0) > 250 }); } catch (e) { console.error('[bot]', room.kind, e); }
    botLoad(Date.now());
    botMs += Date.now() - t0;
    if (!m) return;
    const e = applyMove(room, BOT_SEAT, m);
    push(room);
    if (e) return console.warn('[bot] ход отклонён:', room.kind, e, JSON.stringify(m));
    scheduleBot(room);
  }, delay === undefined ? (G.botDelay || 650) : delay);
}

// ---------- Места: переподключение и отключения ----------
function cancelDrop(room, id) {
  const t = room.drops.get(id);
  if (t) { clearTimeout(t); room.drops.delete(id); }
}

function scheduleDrop(room, id) {
  if (!id || id === BOT_ID) return;
  cancelDrop(room, id);
  const ms = room.isBot ? GRACE_BOT_MS : gameActive(room) ? GRACE_GAME_MS : GRACE_MENU_MS;
  room.drops.set(id, setTimeout(() => {
    room.drops.delete(id);
    if (rooms.get(room.code) !== room) return;
    const seat = room.ids.indexOf(id);
    if (seat >= 0 && !room.ws[seat]) removeSeat(room, seat);
  }, ms));
}

// Освободить место: явный выход, переход в другую комнату или истёкшее ожидание переподключения
function removeSeat(room, seat) {
  const id = room.ids[seat], name = room.names[seat], sock = room.ws[seat];
  cancelDrop(room, id);
  room.ids[seat] = null;
  room.names[seat] = '';
  room.ws[seat] = null;
  if (sock && sock.room === room) { sock.room = null; sock.seat = -1; }
  if (room.isBot || humans(room) === 0) {
    room.specs.forEach(s => err(s.ws, 'Комната закрыта', 'no_room'));
    return deleteRoom(room);
  }
  clearTimeout(room.botTimer);
  room.g = null;
  room.kind = null;
  room.rematch = [];
  compactSeats(room);
  if (players(room) < 2) room.inMenu = false;
  notify(room, { t: 'note', k: 'left', name });
  push(room);
}

function removeSpectator(room, ws) {
  const i = room.specs.findIndex(s => s.ws === ws);
  if (i < 0) return;
  room.specs.splice(i, 1);
  push(room);
}

function leaveCurrent(ws) {
  ws.lastState = null;
  const room = ws.room;
  if (room) {
    if (ws.spec) removeSpectator(room, ws);
    else if (ws.seat >= 0 && room.ws[ws.seat] === ws) removeSeat(room, ws.seat);
  }
  ws.room = null;
  ws.seat = -1;
  ws.spec = false;
}

function dropFromQueue(ws) {
  for (let i = mmQueue.length - 1; i >= 0; i--) if (mmQueue[i].ws === ws) mmQueue.splice(i, 1);
}

// Жив ли сокет на самом деле: после обрыва сети сервер ещё долго считает его открытым
function probeAlive(sock, ms) {
  return new Promise(resolve => {
    if (!sock || sock.readyState !== 1) return resolve(false);
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.removeListener('pong', onPong);
      resolve(v);
    };
    const onPong = () => finish(true);
    const timer = setTimeout(() => finish(false), ms);
    sock.on('pong', onPong);
    try { sock.ping(); } catch (_) { finish(false); }
  });
}

function welcome(ws, room, id) {
  room.last = Date.now();
  ws.lastState = null; // вошедшему состояние приходит в любом случае
  sendTo(ws, { t: 'ident', token: id });
  push(room);
  sendTo(ws, { t: 'chatlog', log: room.chat });
}

// Посадить ws на место seat. Прежнее соединение этого места отключается:
// мёртвое — сразу, живое (та же игра в другой вкладке) — с сообщением 'replaced'
// Имя для тех, кто его не ввёл (клиент обычно присылает своё, уже на нужном языке)
const anonName = l => (l === 'en' ? 'Player' : 'Игрок');

function seatPlayer(ws, room, seat, id, name, oldAlive) {
  if (ws.room && (ws.room !== room || ws.spec)) leaveCurrent(ws);
  dropFromQueue(ws);
  cancelDrop(room, id);
  const old = room.ws[seat];
  if (old && old !== ws) {
    old.room = null;
    old.seat = -1;
    if (oldAlive) { sendTo(old, { t: 'replaced' }); old.close(4001, 'replaced'); }
    else old.terminate();
  }
  room.ids[seat] = id;
  room.names[seat] = name || room.names[seat] || 'Игрок ' + (seat + 1);
  room.ws[seat] = ws;
  ws.room = room;
  ws.seat = seat;
  ws.spec = false;
  welcome(ws, room, id);
  if (room.isBot) scheduleBot(room);
}

function seatSpectator(ws, room, id, name) {
  if (ws.room) leaveCurrent(ws);
  dropFromQueue(ws);
  const prev = room.specs.find(s => s.id === id);
  if (prev) {
    if (prev.ws !== ws) { prev.ws.room = null; prev.ws.spec = false; try { prev.ws.close(4001, 'replaced'); } catch (_) {} }
    prev.ws = ws;
    prev.name = name || prev.name;
  } else {
    if (room.specs.length >= MAX_SPECTATORS) return err(ws, 'В комнате нет мест');
    room.specs.push({ id, name: name || 'Зритель', ws });
  }
  ws.room = room;
  ws.seat = -1;
  ws.spec = true;
  welcome(ws, room, id);
}

// Почему нельзя занять в комнате новое место (null — можно)
function newSeatError(room) {
  if (room.isBot) return 'private';
  if (gameActive(room)) return 'busy';
  if (room.ids.indexOf(null) < 0) return 'full';
  return null;
}

function joinAsNew(ws, room, id, name) {
  const e = newSeatError(room);
  if (e === 'private') return err(ws, 'Комната не найдена', 'no_room'); // игра с ботом — личная
  if (e) return seatSpectator(ws, room, id, name); // партия идёт или мест нет — смотрим как зритель
  seatPlayer(ws, room, room.ids.indexOf(null), id, name, false);
}

function handleJoin(ws, m) {
  const code = m.code ? String(m.code).toUpperCase().slice(0, 8) : null;
  const id = clean(m.token) || randId();
  const name = clean(m.name);

  if (!code) {
    if (rooms.size >= MAX_ROOMS) return err(ws, 'Сервер перегружен');
    if (!guard.allowNewRoom(ws.ip)) return err(ws, TOO_FAST);
    const room = newRoom();
    rooms.set(room.code, room);
    return seatPlayer(ws, room, 0, id, name, false);
  }

  // Неверные коды с одного адреса ограничены: перебором чужую комнату не найти
  if (!guard.canTryCode(ws.ip)) return err(ws, TOO_FAST);
  const room = rooms.get(code);
  if (!room) { guard.badCode(ws.ip); return err(ws, 'Комната не найдена', 'no_room'); }
  const seat = room.ids.indexOf(id);
  if (seat < 0) return joinAsNew(ws, room, id, name);

  const old = room.ws[seat];
  if (!old || old === ws || old.readyState !== 1) return seatPlayer(ws, room, seat, id, name, false);

  // Место занято «открытым» соединением с тем же токеном: это либо обрыв сети, о котором сервер
  // ещё не знает (частый случай на телефонах), либо та же игра в другой вкладке. Проверяем пингом.
  ws.joining = true;
  probeAlive(old, 1500).then(alive => {
    ws.joining = false;
    if (ws.readyState !== 1) return;
    if (rooms.get(room.code) !== room) return err(ws, 'Комната не найдена', 'no_room');
    const s = room.ids.indexOf(id);
    if (s < 0) return joinAsNew(ws, room, id, name);
    const cur = room.ws[s];
    const curAlive = alive && cur === old && cur.readyState === 1;
    // Живая вторая вкладка: если есть свободное место, садим её отдельным игроком с новым токеном,
    // иначе (идёт партия, мест нет) она забирает место себе, а прежняя вкладка получает 'replaced'
    if (curAlive && !newSeatError(room)) return joinAsNew(ws, room, randId(), name);
    seatPlayer(ws, room, s, id, name, curAlive);
  });
}

function createBotRoom(ws, m) {
  if (rooms.size >= MAX_ROOMS) return err(ws, 'Сервер временно перегружен');
  if (!guard.allowNewRoom(ws.ip)) return err(ws, TOO_FAST);
  const room = newRoom({ isBot: true, inMenu: true, lang: LANGS.includes(m.lang) ? m.lang : 'ru' });
  room.ids[BOT_SEAT] = BOT_ID;
  room.names[BOT_SEAT] = 'Бот';
  rooms.set(room.code, room);
  seatPlayer(ws, room, 0, clean(m.token) || randId(), clean(m.name) || anonName(m.lang), false);
}

function handleMatchmaking(ws, m) {
  if (rooms.size >= MAX_ROOMS) return err(ws, 'Сервер временно перегружен');
  if (!guard.allowNewRoom(ws.ip)) return err(ws, TOO_FAST);
  const token = clean(m.token) || randId();
  const name = clean(m.name) || anonName(m.lang);
  leaveCurrent(ws);
  // Убираем из очереди устаревшие (> 45 с) и закрытые соединения, а также себя
  const now = Date.now();
  for (let i = mmQueue.length - 1; i >= 0; i--) {
    const q = mmQueue[i];
    if (now - q.time > 45000 || q.ws.readyState !== 1 || q.ws === ws || q.token === token) mmQueue.splice(i, 1);
  }
  // Очередь сразу сводит пары, поэтому в ней ждёт не больше одного игрока
  if (!mmQueue.length) {
    mmQueue.push({ ws, token, name, time: now });
    return sendTo(ws, { t: 'mm_waiting' });
  }
  const opp = mmQueue.shift();
  const room = newRoom({ inMenu: true });
  rooms.set(room.code, room);
  seatPlayer(opp.ws, room, 0, opp.token, opp.name, false);
  seatPlayer(ws, room, 1, token, name, false);
  sendTo(ws, { t: 'mm_matched', code: room.code });
  sendTo(opp.ws, { t: 'mm_matched', code: room.code });
}

function addChat(room, from, name, text, spec) {
  const msg = { from, name, text, ts: Date.now() };
  if (spec) msg.spec = true;
  room.chat.push(msg);
  if (room.chat.length > 100) room.chat.shift();
  notify(room, { t: 'chat', m: msg });
}

// Лимит чата на соединение (в тестах правил соединения ненастоящие и без лимитов)
const chatOk = ws => !ws.limits || ws.limits.chat();

// ---------- Сообщения ----------
function handleMessage(ws, m) {
  if (m.t === 'ping') return sendTo(ws, { t: 'pong' });
  if (ws.joining) return; // ждём проверку прежнего соединения (handleJoin)

  if (m.t === 'bot_room') return createBotRoom(ws, m);
  if (m.t === 'mm_join') return handleMatchmaking(ws, m);
  if (m.t === 'mm_leave') { dropFromQueue(ws); return sendTo(ws, { t: 'mm_cancelled' }); }
  if (m.t === 'join') return handleJoin(ws, m);
  if (m.t === 'leave') {
    dropFromQueue(ws);
    leaveCurrent(ws);
    return sendTo(ws, { t: 'left' });
  }

  const room = ws.room;
  if (!room || rooms.get(room.code) !== room) return err(ws, 'Комната не найдена', 'no_room');

  // Зритель может писать в чат и занять свободное место между партиями
  if (ws.spec) {
    const me = room.specs.find(s => s.ws === ws);
    if (!me) return err(ws, 'Комната не найдена', 'no_room');
    if (m.t === 'chat') {
      if (!chatOk(ws)) return err(ws, TOO_FAST);
      const text = txt(m.text, 300);
      if (text) addChat(room, -1, me.name, text, true);
    } else if (m.t === 'sit') {
      if (newSeatError(room)) return err(ws, 'Сейчас нельзя занять место');
      room.specs.splice(room.specs.indexOf(me), 1);
      seatPlayer(ws, room, room.ids.indexOf(null), me.id, me.name, false);
    }
    return;
  }

  const seat = ws.seat;
  if (seat < 0 || room.ws[seat] !== ws) return err(ws, 'Комната не найдена', 'no_room');
  room.last = Date.now();
  if (LANGS.includes(m.lang)) room.lang = m.lang;

  if (m.t === 'chat') {
    if (!chatOk(ws)) return err(ws, TOO_FAST);
    const text = txt(m.text, 300);
    if (text) addChat(room, seat, room.names[seat], text);
    return;
  }
  // Действия в комнате ограничены по частоте (все игроки вместе): флуд ходами не нагружает сервер
  if (ws.limits && guard.limited(ws.ip) && !room.acts()) return;

  if (m.t === 'open_menu') {
    if (players(room) >= 2) room.inMenu = true;
  } else if (m.t === 'pick') {
    if (gameActive(room)) return; // партия уже идёт
    const e = startError(room, m.k);
    if (e) return err(ws, e);
    const G = GAMES[m.k];
    start(room, m.k, G.options ? G.options(m.opts) : null);
  } else if (m.t === 'menu') {
    toMenu(room);
  } else if (m.t === 'again') {
    // Реванш — когда согласны все игроки (бот согласен всегда)
    if (!room.g || room.g.winner === null) return;
    if (!room.rematch.includes(seat)) room.rematch.push(seat);
    const need = activeSeats(room).filter(s => room.ids[s] !== BOT_ID);
    if (need.every(s => room.rematch.includes(s))) {
      const e = startError(room, room.kind); // состав мог измениться после партии
      if (e) { toMenu(room); err(ws, e); }
      else start(room, room.kind);
    }
  } else if (room.g) {
    const e = applyMove(room, seat, m);
    if (e) err(ws, e);
    else scheduleBot(room, GAMES[room.kind].botReply || 450);
  }
  push(room, ws);
}

function onClose(ws) {
  dropFromQueue(ws);
  const room = ws.room;
  if (room && ws.spec) removeSpectator(room, ws);
  else if (room && ws.seat >= 0 && room.ws[ws.seat] === ws) {
    room.ws[ws.seat] = null;
    scheduleDrop(room, room.ids[ws.seat]); // место ждёт переподключения, потом освобождается
    push(room);
  }
  ws.room = null;
  ws.seat = -1;
  ws.spec = false;
}

// Уборка заброшенных комнат
function sweep(now) {
  for (const room of [...rooms.values()]) {
    const connected = everyone(room).some(w => w && w.readyState === 1);
    const idle = now - room.last;
    if ((!connected && idle > 10 * 60e3) || idle > 3 * 3600e3) {
      everyone(room).forEach(w => err(w, 'Комната закрыта из-за бездействия', 'no_room'));
      deleteRoom(room);
    }
  }
}

// ---------- Сохранение между перезапусками ----------
const SAVED = ['code', 'ids', 'names', 'kind', 'g', 'opts', 'score', 'gid', 'chat', 'last', 'isBot', 'inMenu', 'lang', 'rematch'];

function snapshot() {
  const out = [];
  for (const room of rooms.values()) {
    const o = {};
    for (const k of SAVED) o[k] = room[k];
    // Рисунки «Портретов» (до мегабайта каждый) не сохраняем: после перезапуска такая комната — в меню игр
    if (o.kind === 'pt') { o.kind = null; o.g = null; o.inMenu = true; o.rematch = []; }
    out.push(o);
  }
  return out;
}

function restore(list, maxAgeMs) {
  const now = Date.now();
  let n = 0;
  for (const o of list || []) {
    if (!o || typeof o.code !== 'string' || rooms.has(o.code) || now - o.last > maxAgeMs) continue;
    if (o.kind && !GAMES[o.kind]) continue;
    const room = newRoom({});
    for (const k of SAVED) if (o[k] !== undefined) room[k] = o[k];
    room.last = now; // отсчёт простоя — с момента запуска
    if (room.kind === 'memo' && room.g && room.g.closing) GAMES.memo.closePair(room);
    rooms.set(room.code, room);
    room.ids.forEach(id => scheduleDrop(room, id));
    n++;
  }
  return n;
}

module.exports = {
  rooms, mmQueue, state, handleMessage, onClose, sweep, snapshot, restore, sendTo, expectsImage,
  _: { startError, newRoom, start, applyMove, BOT_ID }
};
