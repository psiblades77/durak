'use strict';
// Раздача статики из public/.
// • Текстовые файлы сжимаются заранее (brotli 11 и gzip 9) в фоновом потоке, а не на каждый запрос.
// • В HTML к ссылкам на свои скрипты, стили и картинки дописывается ?v=<хэш содержимого>. Такие адреса
//   браузер кэширует на год (immutable): повторный заход не делает ни одного запроса за ними,
//   а после релиза хэш меняется, и новый файл скачивается сразу.
// • Ссылки для превью (og:image, og:url) становятся абсолютными: PUBLIC_URL или адрес из запроса.
// • ETag/304, честный 404 для отсутствующих файлов, остальные пути — одностраничное приложение.
// • Политика безопасности контента (CSP): скрипты только свои и с https (реклама), встроенные —
//   только наши, по хэшу; обработчики в разметке (onerror=… и т. п.) запрещены — это главная защита от XSS.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};
const COMPRESSIBLE = new Set(['.html', '.js', '.json', '.css', '.svg', '.txt', '.xml', '.webmanifest']);
// Без ?v= эти файлы браузер перепроверяет по ETag: они меняются с каждым релизом
const REVALIDATE = new Set(['.html', '.js', '.json', '.css', '.webmanifest', '.txt', '.xml']);
const IMMUTABLE = 'public, max-age=31536000, immutable';

// Свои ресурсы в атрибутах src/href: относительные пути к .js/.css/.svg/.png/.webmanifest
const ASSET_RE = /(\s(?:src|href)=")((?![a-z][a-z0-9+.-]*:|\/\/|#)[^"?#]+\.(?:js|css|svg|png|webmanifest))(")/gi;
const OG_RE = /(<meta\s+(?:property|name)="(?:og:image|og:url|twitter:image)"\s+content=")\/([^"]*)"/g;
const PUBLIC_URL = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const INLINE_SCRIPT_RE = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
// CSP=report-only — только сообщать о нарушениях в консоль браузера, CSP=off — не отправлять заголовок
const CSP_MODE = String(process.env.CSP || 'on').toLowerCase();
const CSP_HEADER = CSP_MODE === 'report-only' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';

const shortHash = buf => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
const cache = new Map();
const loading = new Map(); // файл → ожидающие колбэки: одновременные запросы не читают и не сжимают файл повторно

// CSP для страницы: хэши её встроенных скриптов (тема и язык до отрисовки) + источники рекламы Google.
// AdSense берёт скрипты и фреймы с меняющихся доменов Google, поэтому для внешних — https: целиком,
// а 'unsafe-eval' Google требует в своей рекомендованной политике
function cspFor(html) {
  const hashes = [];
  html.replace(INLINE_SCRIPT_RE, (m, code) => {
    // Браузер считает хэш после того, как парсер HTML превратил переводы строк CRLF и CR в LF
    const text = code.replace(/\r\n?/g, '\n');
    hashes.push(`'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`);
    return m;
  });
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')} 'unsafe-eval' https:`.replace(/\s+/g, ' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' ws: wss: https:",
    "frame-src https:",
    "worker-src 'self' blob:",
    "media-src 'self' data: blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'"
  ].join('; ');
}

function compress(raw, cb) {
  let left = 2;
  const out = {};
  const done = (k, e, buf) => { if (!e) out[k] = buf; if (--left === 0) cb(out); };
  zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, (e, b) => done('br', e, b));
  zlib.gzip(raw, { level: 9 }, (e, b) => done('gz', e, b));
}

// Готовый ответ: тело, сжатые варианты, ETag
function makeBody(raw, ext, cb) {
  const body = { raw, etag: `W/"${shortHash(raw)}"` };
  if (!COMPRESSIBLE.has(ext) || raw.length <= 1024) return cb(body);
  compress(raw, z => cb(Object.assign(body, z)));
}

// HTML: дописываем ?v= и запоминаем, от каких файлов он зависит (их изменение пересобирает HTML)
function versionHtml(text, file, pubDir) {
  const deps = [];
  const out = text.replace(ASSET_RE, (m, pre, url, post) => {
    const f = path.resolve(url.charAt(0) === '/' ? pubDir : path.dirname(file), url.replace(/^\/+/, ''));
    if (!f.startsWith(pubDir + path.sep)) return m;
    try {
      const st = fs.statSync(f);
      deps.push({ f, mtimeMs: st.mtimeMs, size: st.size });
      return pre + url + '?v=' + shortHash(fs.readFileSync(f)) + post;
    } catch (_) {
      return m;
    }
  });
  return { out, deps };
}

const depsFresh = deps => deps.every(d => {
  try { const st = fs.statSync(d.f); return st.mtimeMs === d.mtimeMs && st.size === d.size; } catch (_) { return false; }
});

function load(file, stats, pubDir, cb) {
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === stats.mtimeMs && hit.size === stats.size && (!hit.deps || depsFresh(hit.deps))) return cb(null, hit);
  const waiting = loading.get(file);
  if (waiting) return waiting.push(cb);
  loading.set(file, [cb]);
  const finish = (e, entry) => {
    const list = loading.get(file) || [];
    loading.delete(file);
    list.forEach(f => f(e, entry));
  };
  fs.readFile(file, (e, raw) => {
    if (e) return finish(e);
    const ext = path.extname(file);
    const entry = { mtimeMs: stats.mtimeMs, size: stats.size, ext };
    if (ext === '.html') {
      const v = versionHtml(raw.toString('utf8'), file, pubDir);
      entry.deps = v.deps;
      entry.template = v.out;
      OG_RE.lastIndex = 0;
      entry.needsOrigin = OG_RE.test(v.out);
      entry.variants = new Map(); // адрес сайта → готовый ответ (обычно один)
      entry.csp = cspFor(v.out);
      raw = Buffer.from(v.out, 'utf8');
    }
    makeBody(raw, ext, body => {
      Object.assign(entry, body);
      if (cache.size > 300) cache.clear();
      cache.set(file, entry);
      finish(null, entry);
    });
  });
}

// Адрес сайта для абсолютных ссылок в превью: PUBLIC_URL, иначе из заголовков (за прокси — X-Forwarded-*)
function originOf(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const fh = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(fh)) return '';
  const fp = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = fp === 'https' || fp === 'http' ? fp : (req.socket && req.socket.encrypted ? 'https' : 'http');
  return proto + '://' + fh;
}

function bodyFor(entry, req, cb) {
  if (!entry.needsOrigin) return cb(entry);
  const origin = originOf(req);
  if (!origin) return cb(entry);
  const v = entry.variants.get(origin);
  if (v) return cb(v);
  // Вариантов не больше 8: иначе запросы с выдуманными Host заставляли бы сервер сжимать страницу заново каждый раз
  if (entry.variants.size >= 8) return cb(entry);
  makeBody(Buffer.from(entry.template.replace(OG_RE, (m, pre, rest) => `${pre}${origin}/${rest}"`), 'utf8'), '.html', body => {
    if (entry.variants.size < 8) entry.variants.set(origin, body); // чужие Host не раздувают память
    cb(body);
  });
}

const isHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted);

function handler(pubDir) {
  pubDir = path.resolve(pubDir);
  return (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end('Method Not Allowed');
    }
    const [pathname, query] = String(req.url || '/').split('?');
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('ok');
    }

    let rel = 'index.html';
    try {
      const decoded = decodeURIComponent(pathname);
      const normalized = path.normalize(decoded).replace(/^([/\\]|\.\.[/\\])+/, '');
      if (normalized && normalized !== '.') rel = normalized;
    } catch (_) {
      res.writeHead(400);
      return res.end('Bad Request');
    }
    const file = path.resolve(pubDir, rel);
    if (!file.startsWith(pubDir + path.sep) && file !== pubDir) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    const versioned = /(^|&)v=/.test(query || '');

    const serve = (fp, stats) => load(fp, stats, pubDir, (e, entry) => {
      if (e) { res.writeHead(500); return res.end('Error loading asset'); }
      bodyFor(entry, req, body => {
        const ext = entry.ext;
        const headers = {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': versioned && ext !== '.html' ? IMMUTABLE : REVALIDATE.has(ext) ? 'no-cache' : 'public, max-age=86400',
          'ETag': body.etag,
          'Vary': 'Accept-Encoding'
        };
        if (ext === '.html') {
          headers['Cross-Origin-Opener-Policy'] = 'same-origin-allow-popups';
          if (CSP_MODE !== 'off' && entry.csp) headers[CSP_HEADER] = entry.csp + (isHttps(req) ? '; upgrade-insecure-requests' : '');
        }
        const inm = req.headers['if-none-match'];
        if (inm && inm.split(/\s*,\s*/).includes(body.etag)) {
          res.writeHead(304, headers);
          return res.end();
        }
        let out = body.raw;
        const ae = String(req.headers['accept-encoding'] || '');
        if (body.br && /\bbr\b/.test(ae)) { out = body.br; headers['Content-Encoding'] = 'br'; }
        else if (body.gz && /\bgzip\b/.test(ae)) { out = body.gz; headers['Content-Encoding'] = 'gzip'; }
        headers['Content-Length'] = out.length;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : out);
      });
    });

    fs.stat(file, (err, stats) => {
      if (!err && stats.isFile()) return serve(file, stats);
      // Отсутствующий файл (картинка, favicon.ico…) — честный 404, а не index.html с кодом 200
      if (path.extname(rel)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      // Любой другой путь — одностраничное приложение
      const index = path.join(pubDir, 'index.html');
      fs.stat(index, (e2, st2) => {
        if (e2) { res.writeHead(500); return res.end('Error loading asset'); }
        serve(index, st2);
      });
    });
  };
}

// Прогрев при старте: всё текстовое читается и сжимается заранее, первый посетитель не ждёт
function warm(pubDir, done) {
  pubDir = path.resolve(pubDir);
  const files = [];
  (function walk(dir) {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of list) {
      const f = path.join(dir, d.name);
      if (d.isDirectory()) walk(f);
      else if (COMPRESSIBLE.has(path.extname(f))) files.push(f);
    }
  })(pubDir);
  let left = files.length;
  if (!left) return done && done(0);
  files.forEach(f => fs.stat(f, (e, st) => {
    const next = () => { if (--left === 0 && done) done(files.length); };
    if (e) return next();
    load(f, st, pubDir, next);
  }));
}

module.exports = { handler, warm };
