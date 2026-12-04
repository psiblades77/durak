'use strict';
// Раздача статики из public/: сжатие br/gzip, ETag/304, 404 для отсутствующих файлов
const fs = require('fs'), path = require('path'), zlib = require('zlib');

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
// Текстовые файлы отдаём сжатыми: важно для мобильного интернета
const COMPRESSIBLE = new Set(['.html', '.js', '.json', '.css', '.svg', '.txt', '.xml', '.webmanifest']);
// Эти файлы меняются при каждом релизе: браузер перепроверяет их по ETag, а не берёт из кэша вслепую
const REVALIDATE = new Set(['.html', '.js', '.json', '.css', '.webmanifest', '.txt']);
const cache = new Map();

function load(file, stats, cb) {
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === stats.mtimeMs && hit.size === stats.size) return cb(null, hit);
  fs.readFile(file, (e, raw) => {
    if (e) return cb(e);
    const entry = {
      mtimeMs: stats.mtimeMs,
      size: stats.size,
      etag: `W/"${stats.size.toString(36)}-${Math.floor(stats.mtimeMs).toString(36)}"`,
      raw
    };
    if (COMPRESSIBLE.has(path.extname(file)) && raw.length > 1024) {
      entry.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
      entry.gz = zlib.gzipSync(raw, { level: 9 });
    }
    if (cache.size > 200) cache.clear();
    cache.set(file, entry);
    cb(null, entry);
  });
}

function handler(pubDir) {
  pubDir = path.resolve(pubDir);
  return (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      return res.end('Method Not Allowed');
    }
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('ok');
    }

    let rel = 'index.html';
    try {
      const decoded = decodeURIComponent(req.url.split('?')[0]);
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

    const serve = (fp, stats) => load(fp, stats, (e, entry) => {
      if (e) { res.writeHead(500); return res.end('Error loading asset'); }
      const ext = path.extname(fp);
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': REVALIDATE.has(ext) ? 'no-cache' : 'public, max-age=86400',
        'ETag': entry.etag,
        'Vary': 'Accept-Encoding'
      };
      if (ext === '.html') headers['Cross-Origin-Opener-Policy'] = 'same-origin-allow-popups';
      const inm = req.headers['if-none-match'];
      if (inm && inm.split(/\s*,\s*/).includes(entry.etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
      let body = entry.raw;
      const ae = String(req.headers['accept-encoding'] || '');
      if (entry.br && /\bbr\b/.test(ae)) { body = entry.br; headers['Content-Encoding'] = 'br'; }
      else if (entry.gz && /\bgzip\b/.test(ae)) { body = entry.gz; headers['Content-Encoding'] = 'gzip'; }
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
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

module.exports = { handler };
