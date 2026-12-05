'use strict';
// Сетевые тесты: настоящий сервер в отдельном процессе, клиенты по WebSocket
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const zlib = require('zlib');
const WebSocket = require('ws');
const { check, done, sleep } = require('./lib');

const ROOT = path.join(__dirname, '..');
const PORT = 3300 + ((Math.random() * 600) | 0);
const ROOMS_FILE = path.join(os.tmpdir(), `twop-rooms-${process.pid}.json`);
const URL = 'ws://127.0.0.1:' + PORT;

let srv = null;
function startServer() {
  return new Promise((resolve, reject) => {
    srv = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      // Маленькие лимиты, чтобы проверить защиту быстро. Они действуют только на «внешние» адреса (X-Forwarded-For):
      // локальные подключения тестов без этого заголовка не ограничиваются
      env: Object.assign({}, process.env, {
        PORT, GRACE_MENU_MS: 1200, ROOMS_FILE, PERSIST_INTERVAL_MS: 200,
        RL_HTTP_BURST: 40, RL_HTTP_RATE: 1, MAX_WS_PER_IP: 4, RL_WS_BURST: 6, RL_WS_RATE: 0.01,
        RL_ROOM_BURST: 5, RL_ROOM_RATE: 0.01, RL_JOIN_FAIL_BURST: 5, RL_JOIN_FAIL_RATE: 0.01
      }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let log = '';
    const onData = d => { log += d; if (/localhost/.test(log)) resolve(); };
    srv.stdout.on('data', onData);
    srv.stderr.on('data', d => process.stderr.write(d));
    srv.on('exit', code => { if (!/localhost/.test(log)) reject(new Error('server exited ' + code)); });
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!srv || srv.exitCode !== null) return resolve();
    srv.once('exit', () => resolve());
    srv.kill();
  });
}

function client(opts) {
  const ws = new WebSocket(URL, opts || {});
  ws.msgs = [];
  ws.state = null;
  ws.on('message', d => {
    const m = JSON.parse(d);
    ws.msgs.push(m);
    if (m.t === 'state') ws.state = m;
  });
  ws.on('error', () => {});
  return new Promise(res => ws.on('open', () => res(ws)));
}
// Подключение, которое сервер может отклонить: { ok, ws } или { ok: false, status }
function tryWs(headers) {
  return new Promise(res => {
    const ws = new WebSocket(URL, { headers: headers || {} });
    ws.msgs = [];
    ws.on('message', d => { const m = JSON.parse(d); ws.msgs.push(m); if (m.t === 'state') ws.state = m; });
    ws.on('open', () => res({ ok: true, ws }));
    ws.on('unexpected-response', (req, r) => { res({ ok: false, status: r.statusCode }); req.destroy(); });
    ws.on('error', e => res({ ok: false, error: e.message }));
  });
}
const closed = ws => new Promise(res => { if (ws.readyState === 3) return res(ws.closeCode); ws.on('close', c => { ws.closeCode = c; res(c); }); });
const send = (ws, o) => ws.send(JSON.stringify(o));
const last = (ws, t) => ws.msgs.slice().reverse().find(m => m.t === t);

function get(p, headers, method) {
  return new Promise((res, rej) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: p, headers: headers || {}, method: method || 'GET' }, r => {
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', rej);
    req.end();
  });
}

async function room2(tokA, tokB, optsA) {
  const a = await client(optsA), b = await client();
  send(a, { t: 'join', token: tokA, name: 'A' }); await sleep(120);
  const code = a.state.code;
  send(b, { t: 'join', code, token: tokB, name: 'B' }); await sleep(120);
  return { a, b, code };
}

async function main() {
  await startServer();

  // ---------- HTTP ----------
  {
    const r = await get('/', { 'Accept-Encoding': 'gzip, deflate, br' });
    check('http: index сжат br', r.status === 200 && r.headers['content-encoding'] === 'br', r.headers);
    check('http: это приложение', zlib.brotliDecompressSync(r.body).toString().includes('<!DOCTYPE html>'));
    check('http: 304 по ETag', (await get('/', { 'If-None-Match': r.headers.etag })).status === 304);
    check('http: gzip для старых клиентов', (await get('/index.html', { 'Accept-Encoding': 'gzip' })).headers['content-encoding'] === 'gzip');
    check('http: нет файла — 404', (await get('/icons/nope.png')).status === 404);
    const spa = await get('/some/route');
    check('http: путь без расширения — приложение', spa.status === 200 && spa.headers['content-type'].startsWith('text/html'));
    check('http: HEAD без тела', (await get('/', {}, 'HEAD')).body.length === 0);
    check('http: выход из папки заблокирован', !(await get('/..%2f..%2fserver.js')).body.toString().includes('WebSocketServer'));
    check('http: ads.txt', (await get('/ads.txt')).body.toString().includes('pub-'));
    check('http: /healthz', (await get('/healthz')).body.toString() === 'ok');
    for (const f of ['/css/app.css', '/js/app.js']) {
      const x = await get(f);
      check('http: отдаётся ' + f, x.status === 200 && x.body.length > 1000, x.status);
    }
    // Версии ресурсов: в HTML ссылки с ?v=<хэш>, такие файлы кэшируются на год, без версии — перепроверяются
    const html = (await get('/', { Host: 'games.example:8080', 'X-Forwarded-Proto': 'https' })).body.toString();
    const m = /src="(js\/app\.js\?v=([0-9a-f]{10}))"/.exec(html);
    check('http: у скриптов в HTML есть версия', !!m && /href="css\/app\.css\?v=[0-9a-f]{10}"/.test(html), html.slice(0, 200));
    if (m) {
      const vx = await get('/' + m[1]);
      check('http: версия = хэш содержимого', require('crypto').createHash('sha1').update(vx.body).digest('hex').slice(0, 10) === m[2]);
      check('http: файл с версией кэшируется надолго', /immutable/.test(vx.headers['cache-control']), vx.headers['cache-control']);
    }
    check('http: без версии — перепроверка', (await get('/js/app.js')).headers['cache-control'] === 'no-cache');
    check('http: превью — абсолютный адрес картинки', html.includes('content="https://games.example:8080/icons/og-image.jpg"'));
    const bad = (await get('/', { Host: 'evil"><script>' })).body.toString();
    check('http: кривой Host не попадает в страницу', !bad.includes('evil') && bad.includes('content="/icons/og-image.jpg"'));
    check('http: картинка превью на месте', (await get('/icons/og-image.jpg')).status === 200);
    check('http: robots.txt', (await get('/robots.txt')).body.toString().includes('User-agent'));
    check('http: HSTS только по https', !!(await get('/', { 'X-Forwarded-Proto': 'https' })).headers['strict-transport-security'] && !(await get('/')).headers['strict-transport-security']);
    check('http: политика с версией скрипта языка', /src="js\/lang\.js\?v=/.test((await get('/privacy.html')).body.toString()));
  }

  // ---------- Вход посреди партии — зрителем ----------
  {
    const { a, b, code } = await room2('ta', 'tb');
    send(a, { t: 'pick', k: 'ttt' }); await sleep(120);
    const c = await client();
    send(c, { t: 'join', code, token: 'tc', name: 'C' }); await sleep(150);
    check('зритель: вошёл в идущую партию как зритель', c.state && c.state.spec === true && c.state.me === -1, c.state && { spec: c.state.spec, me: c.state.me });
    check('зритель: игроки видят его', a.state.specs.length === 1 && a.state.specs[0] === 'C', a.state.specs);
    send(c, { t: 'cell', i: 4 }); await sleep(100);
    check('зритель: не может ходить', a.state.g.b[4] === -1);
    send(c, { t: 'chat', text: 'привет' }); await sleep(100);
    const chat = last(a, 'chat');
    check('зритель: пишет в чат с пометкой', chat && chat.m.spec === true && chat.m.text === 'привет', chat);
    send(c, { t: 'sit' }); await sleep(100);
    check('зритель: во время партии место не занять', c.state.spec === true && /нельзя занять/.test((last(c, 'err') || {}).m), last(c, 'err'));
    for (const [w, i] of [[a, 0], [b, 3], [a, 1], [b, 4], [a, 2]]) { send(w, { t: 'cell', i }); await sleep(60); }
    check('ttt: победа', a.state.g.winner === 0);
    check('зритель видит конец партии', c.state.g.winner === 0);
    send(c, { t: 'sit' }); await sleep(120);
    check('зритель: после партии садится играть', c.state.spec === false && c.state.me === 2 && a.state.specs.length === 0, c.state && { spec: c.state.spec, me: c.state.me });
    [a, b, c].forEach(x => x.close());
  }

  // ---------- Реванш по согласию ----------
  {
    const { a, b } = await room2('ra1', 'rb1');
    send(a, { t: 'pick', k: 'ttt' }); await sleep(100);
    for (const [w, i] of [[a, 0], [b, 3], [a, 1], [b, 4], [a, 2]]) { send(w, { t: 'cell', i }); await sleep(60); }
    const gid = a.state.gid;
    send(a, { t: 'again' }); await sleep(100);
    check('реванш: один голос — партия не начинается', a.state.gid === gid && JSON.stringify(b.state.rematch) === '[0]', b.state.rematch);
    send(b, { t: 'again' }); await sleep(100);
    check('реванш: оба согласны — новая партия', a.state.gid === gid + 1 && a.state.g.winner === null && a.state.rematch.length === 0);
    [a, b].forEach(x => x.close());
  }

  // ---------- Сдаться ----------
  {
    const { a, b } = await room2('sa', 'sb');
    send(a, { t: 'pick', k: 'chess' }); await sleep(100);
    send(b, { t: 'resign' }); await sleep(100);
    check('сдача: победа соперника и счёт', a.state.g.winner === 0 && a.state.g.resigned === 1 && a.state.score[0] === 1, a.state.g && { w: a.state.g.winner, r: a.state.g.resigned });
    send(a, { t: 'menu' }); await sleep(80);
    send(a, { t: 'pick', k: 'pt' }); await sleep(80);
    send(a, { t: 'resign' }); await sleep(80);
    check('сдача: в «Портретах» сдаваться нельзя', a.state.g.winner === null);
    [a, b].forEach(x => x.close());
  }

  // ---------- Шахматы: ничья по согласию и превращение через сеть ----------
  {
    const { a, b } = await room2('ca', 'cb');
    send(a, { t: 'pick', k: 'chess' }); await sleep(100);
    send(a, { t: 'draw_offer' }); await sleep(80);
    check('шахматы: соперник видит предложение ничьей', b.state.g.drawOffer === 0);
    send(b, { t: 'draw_reply', v: true }); await sleep(80);
    check('шахматы: ничья по согласию', a.state.g.winner === -1 && a.state.g.draw === 'agreed');
    [a, b].forEach(x => x.close());
  }

  // ---------- Дурак: настройки партии ----------
  {
    const { a, b } = await room2('da1', 'db1');
    send(a, { t: 'pick', k: 'durak', opts: { transfer: true } }); await sleep(100);
    check('дурак: переводной включён', a.state.g.transfer === true && a.state.opts.transfer === true, a.state.opts);
    check('дурак: в первом отбое лимит 5', a.state.g.limit === 5);
    check('дурак: у каждого 6 карт, чужих не видно', a.state.g.hand.length === 6 && b.state.g.hand.length === 6 && a.state.g.opp === 6);
    [a, b].forEach(x => x.close());
  }

  // ---------- Переподключение после тихого обрыва ----------
  {
    const { a, b, code } = await room2('ra', 'rb', { autoPong: false });
    send(a, { t: 'pick', k: 'c4' }); await sleep(120);
    a._socket.pause();
    const a2 = await client();
    send(a2, { t: 'join', code, token: 'ra', name: 'A' }); await sleep(2200);
    check('переподключение: то же место', a2.state && a2.state.me === 0);
    check('переподключение: без призрака', JSON.stringify(b.state.peers) === '[true,true,false,false]', b.state.peers);
    check('переподключение: партия цела', a2.state && a2.state.kind === 'c4' && a2.state.g);
    a.terminate(); a2.close(); b.close();
  }

  // ---------- Вторая живая вкладка ----------
  {
    const { a, b, code } = await room2('xa1', 'xb1');
    const a2 = await client();
    send(a2, { t: 'join', code, token: 'xa1', name: 'A' }); await sleep(600);
    check('вторая вкладка: отдельное место', a2.state && a2.state.me === 2);
    check('вторая вкладка: новый токен', (last(a2, 'ident') || {}).token !== 'xa1');
    check('вторая вкладка: первая на месте', a.readyState === 1 && a.state.me === 0);
    [a, b, a2].forEach(x => x.close());
  }

  // ---------- Комната с ботом ----------
  {
    const a = await client();
    send(a, { t: 'bot_room', token: 'ba', name: 'A', lang: 'en' }); await sleep(120);
    const code = a.state.code;
    send(a, { t: 'pick', k: 'pk' }); await sleep(100);
    check('бот: «Поход» нельзя', a.state.kind === null && last(a, 'err'));
    const s = await client();
    send(s, { t: 'join', code, token: 'stranger', name: 'S' }); await sleep(120);
    check('бот: посторонний не войдёт и не будет зрителем', !s.state && (last(s, 'err') || {}).c === 'no_room');
    send(a, { t: 'pick', k: 'memo' }); await sleep(100);
    check('бот: Мемори запускается', a.state.kind === 'memo');
    send(a, { t: 'menu' }); await sleep(80);
    send(a, { t: 'pick', k: 'wd' }); await sleep(100);
    send(a, { t: 'wsetter', who: 'other' }); await sleep(2200);
    check('бот: в Wordies загадал слово', a.state.g.phase === 'guess' && a.state.g.pat && a.state.g.pat.length >= 5, a.state.g);
    send(a, { t: 'menu' }); await sleep(80);
    send(a, { t: 'pick', k: 'chess' }); await sleep(100);
    send(a, { t: 'chess_move', from: 52, to: 36 }); await sleep(1200);
    check('бот: ответил в шахматах', a.state.g.turn === 0 && a.state.g.ply === 2, a.state.g && a.state.g.ply);
    a.close(); await sleep(150);
    const a2 = await client();
    send(a2, { t: 'join', code, token: 'ba', name: 'A' }); await sleep(150);
    check('бот: владелец переподключается', a2.state && a2.state.isBot && a2.state.me === 0 && a2.state.kind === 'chess');
    a2.close(); s.close();
  }

  // ---------- Отключившийся игрок освобождает место ----------
  {
    const { a, b } = await room2('ga', 'gb');
    send(a, { t: 'open_menu' }); await sleep(100);
    b.close(); await sleep(150);
    check('ожидание: место держится сразу после обрыва', a.state.peers[1] === true && a.state.on[1] === false);
    await sleep(1600);
    check('ожидание: место освобождено', JSON.stringify(a.state.peers) === '[true,false,false,false]', a.state.peers);
    check('ожидание: остальным сообщили', (last(a, 'note') || {}).k === 'left');
    a.close();
  }

  // ---------- Без комнаты — назад в лобби ----------
  {
    const a = await client();
    send(a, { t: 'chat', text: 'hi' }); await sleep(100);
    check('нет комнаты → no_room', (last(a, 'err') || {}).c === 'no_room');
    send(a, { t: 'ping' }); await sleep(80);
    check('ping → pong', !!last(a, 'pong'));
    a.close();
  }

  // ---------- Быстрая игра ----------
  {
    const a = await client(), b = await client();
    send(a, { t: 'mm_join', token: '', name: 'A' }); await sleep(100);
    send(b, { t: 'mm_join', token: '', name: 'B' }); await sleep(150);
    check('быстрая игра: оба за столом', a.state && b.state && JSON.stringify(a.state.peers) === '[true,true,false,false]');
    a.close(); b.close();
  }

  // ---------- Мусор не роняет сервер ----------
  {
    const a = await client();
    a.send('x'.repeat(2.5 * 1024 * 1024)); await sleep(400);
    const b = await client();
    b.send(Buffer.from([0xff, 0xfe, 0xfd])); await sleep(150);
    const c = await client();
    send(c, { t: 'join', token: 'zz' }); await sleep(120);
    check('сервер пережил огромное и битое сообщение', !!c.state);
    c.close();
  }

  // ---------- Защита: заголовки, лимиты, Origin ----------
  {
    const r = await get('/');
    const csp = r.headers['content-security-policy'] || '';
    const scriptSrc = (/script-src ([^;]+)/.exec(csp) || [])[1] || '';
    check('csp: заголовок есть', /default-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && /frame-ancestors 'self'/.test(csp), csp);
    check('csp: встроенные обработчики запрещены', !!scriptSrc && !/unsafe-inline/.test(scriptSrc), scriptSrc);
    const html = (await get('/')).body.toString();
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)].map(x => x[1]);
    const okHashes = inline.every(code => csp.includes(`'sha256-${require('crypto').createHash('sha256').update(code.replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`));
    check('csp: встроенные скрипты страницы разрешены по хэшу', inline.length >= 1 && okHashes, inline.length);
    const pcsp = (await get('/privacy.html')).headers['content-security-policy'] || '';
    check('csp: у политики конфиденциальности свой хэш', /sha256-/.test(pcsp) && pcsp !== csp);
    check('csp: за https — upgrade-insecure-requests', /upgrade-insecure-requests/.test((await get('/', { 'X-Forwarded-Proto': 'https' })).headers['content-security-policy']));
    check('http: только GET и HEAD', (await get('/', {}, 'POST')).status === 405);

    // Выдуманные Host: вариантов страницы не больше 8, дальше — общий (без пересжатия на каждый запрос)
    let rel = true;
    for (let i = 0; i < 12; i++) {
      const b = (await get('/', { Host: `h${i}.example` })).body.toString();
      if (i >= 9) rel = rel && b.includes('content="/icons/og-image.jpg"');
    }
    check('http: чужие Host не плодят варианты страницы', rel);

    // Лимит HTTP по IP (в тесте 40 запросов): дальше 429, но /healthz отвечает всегда
    const ip = { 'X-Forwarded-For': '203.0.113.7' };
    let codes = [];
    for (let i = 0; i < 45; i++) codes.push((await get('/robots.txt', ip)).status);
    check('лимит http: после запаса — 429', codes.slice(0, 40).every(c => c === 200) && codes.slice(40).every(c => c === 429), codes.join(','));
    check('лимит http: /healthz не ограничен', (await get('/healthz', ip)).status === 200);
    check('лимит http: адрес берётся последний из X-Forwarded-For (подделка слева не помогает)',
      (await get('/robots.txt', { 'X-Forwarded-For': '198.51.100.1, 203.0.113.7' })).status === 429 &&
      (await get('/robots.txt', { 'X-Forwarded-For': '203.0.113.7, 198.51.100.1' })).status === 200);
    check('лимит http: другие адреса не страдают', (await get('/robots.txt', { 'X-Forwarded-For': '203.0.113.8' })).status === 200);

    // Origin: чужой сайт не подключит своих посетителей к нашему серверу
    const evil = await tryWs({ Origin: 'https://evil.example' });
    check('ws: чужой Origin — отказ', !evil.ok && evil.status === 403, evil);
    const own = await tryWs({ Origin: 'http://127.0.0.1:' + PORT });
    check('ws: свой сайт подключается', own.ok);
    const ios = await tryWs({ Origin: 'capacitor://localhost' });
    check('ws: приложение iOS подключается', ios.ok);
    const proxied = await tryWs({ Origin: 'https://games.example.com', Host: 'games.example.com' });
    check('ws: свой домен за прокси подключается', proxied.ok);
    [own, ios, proxied].forEach(x => x.ok && x.ws.close());

    // Соединений с одного IP — не больше 4 (в тесте), открывать их — не чаще 6 подряд
    const wip = { 'X-Forwarded-For': '198.51.100.20' };
    const socks = [];
    for (let i = 0; i < 4; i++) socks.push(await tryWs(wip));
    const fifth = await tryWs(wip);
    check('ws: лимит соединений с одного IP', socks.every(x => x.ok) && !fifth.ok && fifth.status === 429, fifth);
    check('ws: другой IP подключается', (await tryWs({ 'X-Forwarded-For': '198.51.100.21' })).ok);
    socks.forEach(x => x.ws.close());
    await sleep(150);
    const again = [await tryWs(wip), await tryWs(wip), await tryWs(wip)];
    check('ws: частое переподключение ограничено', again[0].ok && again[1].ok && !again[2].ok && again[2].status === 429, again.map(x => x.ok));
    again.forEach(x => x.ok && x.ws.close());

    // Флуд сообщениями: лишние отбрасываются, а упорный флудер отключается (код 1008)
    const fl = await tryWs({ 'X-Forwarded-For': '198.51.100.30' });
    for (let i = 0; i < 400; i++) fl.ws.send('{"t":"ping"}');
    const code = await Promise.race([closed(fl.ws), sleep(1500).then(() => 'open')]);
    const pongs = fl.ws.msgs.filter(m => m.t === 'pong').length;
    check('ws: флуд — отключение с кодом 1008', code === 1008, code);
    check('ws: при флуде обработана только малая часть', pongs > 0 && pongs < 80, pongs);

    // Большое сообщение вне «Портретов» даже не разбирается
    const big = await client();
    send(big, { t: 'join', token: 'bigA', name: 'A' }); await sleep(100);
    send(big, { t: 'chat', text: 'x'.repeat(100000) }); await sleep(150);
    check('ws: большое сообщение вне рисунка отброшено', !big.msgs.some(m => m.t === 'chat') && big.readyState === 1);
    big.close();

    // Перебор кодов комнат и создание комнат ограничены по IP
    const jg = await tryWs({ 'X-Forwarded-For': '198.51.100.40' });
    for (const c of ['QQQA', 'QQQB', 'QQQC', 'QQQD', 'QQQE', 'QQQF']) { send(jg.ws, { t: 'join', code: c, token: 'jg1' }); await sleep(40); }
    const errs = jg.ws.msgs.filter(m => m.t === 'err').map(m => m.m);
    check('лимит: перебор кодов комнат', errs.slice(0, 5).every(m => /не найдена/.test(m)) && /Слишком часто/.test(errs[5]), errs);
    jg.ws.close();
    const rc = await tryWs({ 'X-Forwarded-For': '198.51.100.41' });
    for (let i = 0; i < 6; i++) { send(rc.ws, { t: 'join', token: 'rc' + i, name: 'R' }); await sleep(40); }
    const rerr = rc.ws.msgs.filter(m => m.t === 'err').map(m => m.m);
    check('лимит: создание комнат с одного IP', rerr.length === 1 && /Слишком часто/.test(rerr[0]), rerr);
    rc.ws.close();

    // Чат: не больше 8 сообщений подряд с соединения
    const ch = await tryWs({ 'X-Forwarded-For': '198.51.100.42' });
    send(ch.ws, { t: 'join', token: 'chA', name: 'C' }); await sleep(100);
    for (let i = 0; i < 12; i++) send(ch.ws, { t: 'chat', text: 'm' + i });
    await sleep(200);
    const sent = ch.ws.msgs.filter(m => m.t === 'chat').length, slow = ch.ws.msgs.filter(m => m.t === 'err' && /Слишком часто/.test(m.m)).length;
    check('лимит: чат', sent === 8 && slow === 4, { sent, slow });
    ch.ws.close();

    // Пустой ход не рассылается всей комнате (иначе один игрок нагружает всех)
    const { a, b } = await room2('amA', 'amB');
    send(a, { t: 'pick', k: 'ttt' }); await sleep(120);
    // Счётчик «в сети» рассылается с задержкой до секунды и может прийти в любой момент: в проверке его не учитываем
    const game = ws => ws.msgs.filter(m => m.t !== 'online');
    const before = game(a).length;
    for (let i = 0; i < 5; i++) send(b, { t: 'cell', i: 4 }); // не его ход
    await sleep(150);
    check('ws: пустые ходы не рассылаются соперникам', game(a).length === before, game(a).slice(before).map(m => m.t));
    check('ws: автор пустого хода получает состояние', game(b).slice(-1)[0].t === 'state');
    [a, b].forEach(x => x.close());

    // Токен от сервера — 16 случайных символов
    const tk = await client();
    send(tk, { t: 'join', name: 'T' }); await sleep(100);
    const ident = last(tk, 'ident');
    check('токен: криптослучайный, 16 символов', ident && /^[A-Za-z0-9_-]{16}$/.test(ident.token), ident);
    tk.close();
  }

  // ---------- «Портреты»: рисунки через сеть ----------
  {
    const { a, b } = await room2('ptA', 'ptB');
    send(a, { t: 'pick', k: 'pt' }); await sleep(100);
    send(a, { t: 'pmode', mode: 'topic' }); await sleep(100);
    send(a, { t: 'pimg', img: 'data:image/jpeg;base64,PHN2Zz4=' }); await sleep(100);
    check('рисунок: не JPEG — отказ', /не принят/.test((last(a, 'err') || {}).m) && a.state.g.done[0] === false);
    const jpeg = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(500000);
    send(a, { t: 'pimg', img: jpeg }); await sleep(200);
    check('рисунок: большой JPEG принят', a.state.g.done[0] === true, a.state.g.done);
    send(a, { t: 'pimg', img: jpeg }); await sleep(150);
    check('рисунок: второй раз большое сообщение не принимается', a.readyState === 1 && a.state.g.done[1] === false);
    send(b, { t: 'pimg', img: 'data:image/jpeg;base64,/9j/BBBB' }); await sleep(150);
    check('рисунок: оба готовы — показываем', a.state.g.phase === 'done' && b.state.g.imgs[0] === jpeg && b.state.g.imgs[1].endsWith('BBBB'));
    [a, b].forEach(x => x.close());
  }

  // ---------- Перезапуск сервера: партия продолжается ----------
  {
    const { a, b, code } = await room2('pa', 'pb');
    send(a, { t: 'pick', k: 'c4' }); await sleep(100);
    send(a, { t: 'col', c: 3 }); await sleep(500); // успевает сохраниться (PERSIST_INTERVAL_MS=200)
    await stopServer();
    await sleep(100);
    await startServer();
    const a2 = await client(), b2 = await client();
    send(a2, { t: 'join', code, token: 'pa', name: 'A' });
    send(b2, { t: 'join', code, token: 'pb', name: 'B' }); await sleep(200);
    check('перезапуск: комната восстановлена', a2.state && a2.state.code === code && a2.state.me === 0 && b2.state && b2.state.me === 1, a2.msgs.slice(-2));
    check('перезапуск: ход сохранился', a2.state && a2.state.kind === 'c4' && a2.state.g.b[38] === 0 && a2.state.g.turn === 1);
    send(b2, { t: 'col', c: 3 }); await sleep(100);
    check('перезапуск: можно играть дальше', a2.state.g.b[31] === 1);
    [a, b, a2, b2].forEach(x => x.close());
  }

  await stopServer();
  try { fs.unlinkSync(ROOMS_FILE); } catch (_) {}
  done();
}

main().catch(async e => {
  console.error(e);
  await stopServer();
  process.exit(1);
});
