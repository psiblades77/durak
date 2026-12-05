'use strict';
// Защита от перегрузки и злоупотреблений (анти-DDoS на уровне приложения).
// • Настоящий IP клиента: за прокси — из X-Forwarded-For, но только если прокси доверенный, иначе заголовок подделывают.
// • Лимиты по IP: HTTP-запросы, открытые TCP-соединения, WebSocket-соединения и скорость их открытия,
//   создание комнат и попытки угадать код комнаты.
// • Лимиты на соединение: сообщения в секунду, байты в секунду, чат.
// • Проверка Origin у WebSocket: чужой сайт не может подключать своих посетителей к нашему серверу.
// Объёмные атаки (забить канал трафиком) приложение не остановит: от них защищает хостинг или Cloudflare, см. docs/DEPLOY.md.
const net = require('net');
const { bucket } = require('./util');

const num = (k, d) => {
  const raw = process.env[k];
  if (raw === undefined || raw === '') return d;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : d;
};

// RATE_LIMIT=0 выключает все лимиты (например, для нагрузочного теста)
const ENABLED = process.env.RATE_LIMIT !== '0';
const LIMITS = {
  httpBurst: num('RL_HTTP_BURST', 300), httpRate: num('RL_HTTP_RATE', 30),     // HTTP-запросов: запас и пополнение в секунду
  socketsPerIp: num('MAX_SOCKETS_PER_IP', 128),                                  // открытых TCP-соединений с одного IP
  wsTotal: num('MAX_WS', 10000),                                                 // WebSocket-соединений на весь сервер
  wsPerIp: num('MAX_WS_PER_IP', 40),                                             // …с одного IP (запас на мобильный NAT)
  wsOpenBurst: num('RL_WS_BURST', 30), wsOpenRate: num('RL_WS_RATE', 0.5),       // новых WebSocket-соединений с IP
  roomBurst: num('RL_ROOM_BURST', 30), roomRate: num('RL_ROOM_RATE', 0.25),      // новых комнат с IP
  joinFailBurst: num('RL_JOIN_FAIL_BURST', 20), joinFailRate: num('RL_JOIN_FAIL_RATE', 0.2), // неверных кодов комнат с IP
  msgBurst: 40, msgRate: 15,          // сообщений на соединение
  byteBurst: 2.5e6, byteRate: 64e3,   // байт на соединение: один рисунок проходит, поток мусора — нет
  chatBurst: 8, chatRate: 0.7,        // сообщений в чат на соединение
  strikeBurst: 60, strikeRate: 1      // нарушений лимитов до принудительного отключения
};

// ---------- IP клиента ----------
const plainIp = a => String(a || '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  const l = ip.toLowerCase();
  return l === '::1' || /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
}
const isLoopback = ip => ip === '::1' || /^127\./.test(ip);

// TRUST_PROXY: сколько прокси стоит перед приложением и дописывает X-Forwarded-For.
// auto (по умолчанию) — один, если соединение пришло с внутреннего адреса (nginx на той же машине,
// балансировщик облака), и ни одного, если напрямую из интернета: тогда заголовок не подделать.
const TRUST = String(process.env.TRUST_PROXY || 'auto').toLowerCase();
function hopsFor(peer) {
  if (TRUST === 'auto') return isPrivate(peer) ? 1 : 0;
  if (TRUST === 'true' || TRUST === 'yes') return 1;
  const n = parseInt(TRUST, 10);
  return n > 0 ? Math.min(n, 10) : 0;
}

// IP клиента для запроса (HTTP или WebSocket). Каждый прокси дописывает адрес в конец X-Forwarded-For,
// поэтому берём N-й с конца: всё левее мог написать сам клиент.
function clientIp(req) {
  const peer = plainIp(req.socket && req.socket.remoteAddress);
  const hops = hopsFor(peer);
  if (!hops) return peer;
  const list = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return peer;
  const ip = plainIp(list[Math.max(0, list.length - hops)]);
  return net.isIP(ip) ? ip : peer;
}

// Прямое локальное соединение без прокси (разработка, тесты, проверка здоровья в контейнере) — без лимитов
const exempt = (ip, req) => !ENABLED || (isLoopback(ip) && !(req && req.headers['x-forwarded-for']));

// IPv6: у одного абонента обычно целая сеть /64 — считаем её одним адресом, иначе лимит обходят сменой адреса
function ipKey(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? null : tail ? tail.split(':') : [];
  const groups = t === null ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill('0'), t);
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

// ---------- Ведро токенов ----------
// Запас burst, пополняется на rate в секунду. take(n) — потратить, если есть.
class Limiter {
  constructor(burst, rate) { this.burst = burst; this.rate = rate; this.map = new Map(); }
  _get(key, now) {
    let b = this.map.get(key);
    if (!b) {
      if (this.map.size >= 200000) this.sweep(now, true);
      b = { t: this.burst, at: now };
      this.map.set(key, b);
    } else {
      b.t = Math.min(this.burst, b.t + ((now - b.at) / 1000) * this.rate);
      b.at = now;
    }
    return b;
  }
  take(key, n = 1) {
    if (!this.burst) return true;
    const b = this._get(key, Date.now());
    if (b.t < n) return false;
    b.t -= n;
    return true;
  }
  has(key, n = 1) {
    if (!this.burst) return true;
    return this._get(key, Date.now()).t >= n;
  }
  // Полные вёдра ничего не помнят — удаляем; при переполнении карты (атака с множества адресов) — всё
  sweep(now, hard) {
    if (hard) return this.map.clear();
    for (const [k, b] of this.map) if (b.t + ((now - b.at) / 1000) * this.rate >= this.burst) this.map.delete(k);
  }
}

const http = new Limiter(LIMITS.httpBurst, LIMITS.httpRate);
const wsOpen = new Limiter(LIMITS.wsOpenBurst, LIMITS.wsOpenRate);
const roomNew = new Limiter(LIMITS.roomBurst, LIMITS.roomRate);
const joinFail = new Limiter(LIMITS.joinFailBurst, LIMITS.joinFailRate);
const wsCount = new Map();     // ключ IP → открытых WebSocket
const sockCount = new Map();   // ключ IP → открытых TCP-соединений

setInterval(() => {
  const now = Date.now();
  [http, wsOpen, roomNew, joinFail].forEach(l => l.sweep(now));
}, 60e3).unref();

const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const dec = (m, k) => { const v = (m.get(k) || 0) - 1; if (v > 0) m.set(k, v); else m.delete(k); };

// ---------- HTTP ----------
// TCP-соединения с одного адреса (медленные атаки вроде slowloris). За прокси все соединения идут от него,
// поэтому здесь считаем только прямые подключения из интернета — за прокси это делает он сам (см. deploy/nginx.conf).
function attachServer(srv) {
  srv.on('connection', sock => {
    if (!ENABLED || !LIMITS.socketsPerIp) return;
    const peer = plainIp(sock.remoteAddress);
    if (hopsFor(peer) || isLoopback(peer)) return;
    const k = ipKey(peer);
    if ((sockCount.get(k) || 0) >= LIMITS.socketsPerIp) return sock.destroy();
    inc(sockCount, k);
    sock.once('close', () => dec(sockCount, k));
  });
}

// Можно ли обслужить HTTP-запрос
function allowHttp(req) {
  const ip = clientIp(req);
  return exempt(ip, req) || http.take(ipKey(ip));
}

// ---------- WebSocket ----------
const ALLOWED = String(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);
const PUBLIC_HOST = (() => { try { return new URL(process.env.PUBLIC_URL).hostname.toLowerCase(); } catch (_) { return ''; } })();
const hostName = h => String(h || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');

// Браузер всегда присылает Origin. Пускаем свой сайт, приложение iOS (capacitor://), локальную разработку
// и адреса из ALLOWED_ORIGINS. Без Origin приходят не браузеры (тесты, утилиты) — им заголовок ничего не даёт.
function originAllowed(req) {
  const o = req.headers.origin;
  if (!o) return true;
  const lo = String(o).toLowerCase();
  if (ALLOWED.includes(lo) || ALLOWED.includes('*')) return true;
  let u;
  try { u = new URL(lo); } catch (_) { return false; }
  if (u.protocol === 'capacitor:' || u.protocol === 'ionic:') return true;
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (PUBLIC_HOST && h === PUBLIC_HOST) return true;
  return h === hostName(req.headers.host) || h === hostName(req.headers['x-forwarded-host']);
}

// Решение о WebSocket-подключении: null — пускаем (место уже занято, освободит release), иначе [код, текст]
function admitWs(req, total) {
  if (!originAllowed(req)) return [403, 'Forbidden'];
  const ip = clientIp(req);
  req.clientIp = ip;
  if (!ENABLED) return null;
  if (LIMITS.wsTotal && total >= LIMITS.wsTotal) return [503, 'Service Unavailable'];
  if (exempt(ip, req)) return null;
  const k = ipKey(ip);
  if (LIMITS.wsPerIp && (wsCount.get(k) || 0) >= LIMITS.wsPerIp) return [429, 'Too Many Requests'];
  if (!wsOpen.take(k)) return [429, 'Too Many Requests'];
  inc(wsCount, k);
  req.wsKey = k;
  return null;
}
const releaseWs = req => { if (req.wsKey) { dec(wsCount, req.wsKey); req.wsKey = null; } };

function rejectUpgrade(socket, [code, text]) {
  try {
    socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${text.length}\r\n` +
      (code === 429 || code === 503 ? 'Retry-After: 30\r\n' : '') + `\r\n${text}`);
  } catch (_) {}
  setTimeout(() => socket.destroy(), 1000).unref();
}

// Лимиты конкретного соединения; on: false — прямое локальное подключение, лимитов нет
function connLimits(req) {
  if (!ENABLED || (req && exempt(req.clientIp || clientIp(req), req))) { const yes = () => true; return { on: false, msg: yes, bytes: yes, chat: yes, strike: yes }; }
  return {
    on: true,
    msg: bucket(LIMITS.msgBurst, LIMITS.msgRate),
    bytes: bucket(LIMITS.byteBurst, LIMITS.byteRate),
    chat: bucket(LIMITS.chatBurst, LIMITS.chatRate),
    strike: bucket(LIMITS.strikeBurst, LIMITS.strikeRate) // false — пора отключать
  };
}

// ---------- Комнаты ----------
// ip — адрес соединения с лимитами; у освобождённых от лимитов соединений он пустой (см. server.js)
const keyOf = ip => (!ip || !ENABLED ? null : ipKey(ip));
// Действуют ли на этот адрес лимиты
const limited = ip => !!keyOf(ip);
// Создать новую комнату (своя, с ботом, быстрая игра)
const allowNewRoom = ip => { const k = keyOf(ip); return !k || roomNew.take(k); };
// Можно ли сейчас пробовать код комнаты; неверный код тратит попытку (перебор кодов)
const canTryCode = ip => { const k = keyOf(ip); return !k || joinFail.has(k); };
const badCode = ip => { const k = keyOf(ip); if (k) joinFail.take(k); };

module.exports = {
  LIMITS, ENABLED, clientIp, ipKey, isPrivate, originAllowed, attachServer, allowHttp,
  admitWs, releaseWs, rejectUpgrade, connLimits, allowNewRoom, canTryCode, badCode, limited, Limiter
};
