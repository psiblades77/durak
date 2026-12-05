'use strict';
// Игры для двоих — сервер: статика из public/ + WebSocket с игровой логикой.
// Логика разнесена по модулям: src/games (правила и боты), src/rooms.js (комнаты),
// src/http.js (раздача файлов), src/persist.js (сохранение комнат между перезапусками),
// src/guard.js (лимиты и защита от перегрузки).
const http = require('http'), path = require('path');
const { WebSocketServer } = require('ws');
const { handler, warm } = require('./src/http');
const R = require('./src/rooms');
const persist = require('./src/persist');
const guard = require('./src/guard');
const { IMG_MAX } = require('./src/games/party');

const HEARTBEAT_MS = 25e3; // пинг соединений: находит «мёртвые» сокеты и не даёт прокси рвать простаивающие
// Обычные сообщения — сотни байт. Крупное бывает только одно: рисунок в «Портретах»
const SMALL_MSG = 16 * 1024;
const MAX_PAYLOAD = IMG_MAX + 4096;

const PUBLIC_DIR = path.join(__dirname, 'public');
const serveStatic = handler(PUBLIC_DIR);
const srv = http.createServer((req, res) => {
  // Проверка здоровья не ограничивается: её делает сам хостинг
  if (!guard.allowHttp(req) && req.url !== '/healthz') {
    res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '10', 'Cache-Control': 'no-store' });
    return res.end('Too Many Requests');
  }
  serveStatic(req, res);
});
// За балансировщиком/прокси: keep-alive дольше их простоя (обычно 60 с), иначе изредка бывают 502.
// Заголовки запроса должны прийти за 20 с, весь запрос — за 30 с: медленные клиенты не держат соединения часами
srv.keepAliveTimeout = 65e3;
srv.headersTimeout = 20e3;
srv.requestTimeout = 30e3;
srv.maxHeadersCount = 64;
guard.attachServer(srv);

// Сжатие сообщений выключено: оно дорого по памяти и открывает «zip-бомбы»
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: false });
wss.on('error', e => console.error('[wss] error:', e.message));

// Подключение проверяется до рукопожатия: чужой сайт, превышение лимитов — отказ без затрат на WebSocket
srv.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  const no = guard.admitWs(req, wss.clients.size);
  if (no) return guard.rejectUpgrade(socket, no);
  socket.once('close', () => guard.releaseWs(req));
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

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

wss.on('connection', (ws, req) => {
  ws.room = null;
  ws.seat = -1;
  ws.spec = false;
  ws.isAlive = true;
  ws.limits = guard.connLimits(req);
  ws.ip = ws.limits.on ? req.clientIp || '' : ''; // пустой адрес — лимиты комнат не действуют

  // Без обработчика 'error' любое битое или слишком большое сообщение роняло весь процесс
  ws.on('error', () => {});
  ws.on('pong', () => { ws.isAlive = true; });

  R.sendTo(ws, { t: 'online', count: wss.clients.size });
  broadcastOnline();

  // Нарушение лимита: сообщение отбрасывается, а кто нарушает постоянно — отключается
  const strike = () => { if (!ws.limits.strike()) ws.close(1008, 'rate limit'); };
  // На ping-кадры ws отвечает сам; поток таких кадров считаем как поток сообщений
  ws.on('ping', () => { if (!ws.limits.msg()) strike(); });

  ws.on('message', (raw, isBinary) => {
    ws.isAlive = true;
    if (isBinary) return strike();
    if (!ws.limits.bytes(raw.length) || !ws.limits.msg()) return strike();
    // Большое сообщение разбираем, только когда игрок действительно может прислать рисунок
    if (raw.length > SMALL_MSG && !R.expectsImage(ws)) return strike();
    let m;
    try { m = JSON.parse(raw); } catch (_) { return strike(); }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return strike();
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
function shutdown(sig, code) {
  if (stopping) return;
  stopping = true;
  persist.saveSync(R.snapshot());
  console.log(`${sig}: комнаты сохранены, сервер остановлен`);
  // Код 1012 («перезапуск сервиса»): клиенты сразу переподключатся
  for (const ws of wss.clients) { try { ws.close(1012, 'restart'); } catch (_) {} }
  setTimeout(() => process.exit(code || 0), 300).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
// Непредвиденная ошибка: сохраняем комнаты и выходим — хостинг перезапустит процесс, партии восстановятся.
// Продолжать работу в неизвестном состоянии опаснее
process.on('uncaughtException', e => { console.error('[fatal]', e); shutdown('uncaughtException', 1); });
process.on('unhandledRejection', e => console.error('[unhandledRejection]', e));

// PORT задаёт хостинг; HOST — если нужно слушать только один интерфейс (например, 127.0.0.1 за nginx)
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || undefined;
srv.listen(PORT, HOST, () => {
  console.log('Игры: http://localhost:' + PORT + (HOST ? ` (слушаю ${HOST})` : ''));
  if (!guard.ENABLED) console.log('Внимание: лимиты выключены (RATE_LIMIT=0)');
  const t = Date.now();
  warm(PUBLIC_DIR, n => console.log(`Статика готова: ${n} файлов сжато за ${Date.now() - t} мс`));
});

module.exports = { srv, wss };
