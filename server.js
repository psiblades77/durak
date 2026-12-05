'use strict';
// Игры для двоих — сервер: статика из public/ + WebSocket с игровой логикой.
// Логика разнесена по модулям: src/games (правила и боты), src/rooms.js (комнаты),
// src/http.js (раздача файлов), src/persist.js (сохранение комнат между перезапусками).
const http = require('http'), path = require('path');
const { WebSocketServer } = require('ws');
const { handler, warm } = require('./src/http');
const R = require('./src/rooms');
const persist = require('./src/persist');

const HEARTBEAT_MS = 25e3; // пинг соединений: находит «мёртвые» сокеты и не даёт прокси рвать простаивающие

const PUBLIC_DIR = path.join(__dirname, 'public');
const srv = http.createServer(handler(PUBLIC_DIR));
// За балансировщиком/прокси: keep-alive дольше их простоя (обычно 60 с), иначе изредка бывают 502
srv.keepAliveTimeout = 65e3;
srv.headersTimeout = 66e3;
// Ограничение размера сообщения: рисунок в «Портретах» до ~1.5 МБ
const wss = new WebSocketServer({ server: srv, maxPayload: 2 * 1024 * 1024 });
wss.on('error', e => console.error('[wss] error:', e.message));

// Счётчик «в сети» рассылаем не чаще раза в секунду: при наплыве подключений это было O(n²)
let onlineTimer = null;
function broadcastOnline() {
  if (onlineTimer) return;
  onlineTimer = setTimeout(() => {
    onlineTimer = null;
    const msg = JSON.stringify({ t: 'online', count: wss.clients.size });
    for (const c of wss.clients) R.sendTo(c, msg);
  }, 1000);
}

wss.on('connection', ws => {
  ws.room = null;
  ws.seat = -1;
  ws.spec = false;
  ws.isAlive = true;
  let count = 0, windowStart = Date.now();

  // Без обработчика 'error' любое битое или слишком большое сообщение роняло весь процесс
  ws.on('error', () => {});
  ws.on('pong', () => { ws.isAlive = true; });

  R.sendTo(ws, { t: 'online', count: wss.clients.size });
  broadcastOnline();

  ws.on('message', raw => {
    ws.isAlive = true;
    // Защита от флуда: не больше 40 сообщений за 2 секунды
    const now = Date.now();
    if (now - windowStart > 2000) { count = 0; windowStart = now; }
    if (++count > 40) return;
    let m;
    try { m = JSON.parse(raw); } catch (_) { return; }
    if (!m || typeof m !== 'object') return;
    try {
      R.handleMessage(ws, m);
    } catch (e) {
      // Ошибка в логике одной комнаты не должна ронять сервер для всех
      console.error('[ws] message handler error:', e);
    }
  });

  ws.on('close', () => {
    try { R.onClose(ws); } catch (e) { console.error('[ws] close handler error:', e); }
    broadcastOnline();
  });
});

// Пинг всех соединений: мёртвые закрываем, живые не дают прокси оборвать простаивающий сокет
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  }
}, HEARTBEAT_MS);

setInterval(() => R.sweep(Date.now()), 300e3);

// Восстанавливаем комнаты после перезапуска: игроки переподключатся по своим токенам
const restored = R.restore(persist.load(), persist.MAX_AGE_MS);
if (restored) console.log(`Восстановлено комнат: ${restored}`);

setInterval(() => {
  if (!R.state.dirty) return;
  R.state.dirty = false;
  persist.save(R.snapshot());
}, Number(process.env.PERSIST_INTERVAL_MS) || 20e3).unref();

let stopping = false;
function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  persist.saveSync(R.snapshot());
  console.log(`${sig}: комнаты сохранены, сервер остановлен`);
  // Код 1012 («перезапуск сервиса»): клиенты сразу переподключатся
  for (const ws of wss.clients) { try { ws.close(1012, 'restart'); } catch (_) {} }
  setTimeout(() => process.exit(0), 300).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// PORT задаёт хостинг; HOST — если нужно слушать только один интерфейс (например, 127.0.0.1 за nginx)
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || undefined;
srv.listen(PORT, HOST, () => {
  console.log('Игры: http://localhost:' + PORT + (HOST ? ` (слушаю ${HOST})` : ''));
  const t = Date.now();
  warm(PUBLIC_DIR, n => console.log(`Статика готова: ${n} файлов сжато за ${Date.now() - t} мс`));
});

module.exports = { srv, wss };
