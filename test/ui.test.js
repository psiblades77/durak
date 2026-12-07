'use strict';
// Браузерные тесты интерфейса: настоящий сервер + headless Chrome/Edge через puppeteer-core.
// npm run test:ui   (нужен puppeteer-core: npm i -D puppeteer-core)
// Переменные: BROWSER — путь к chrome/msedge; SIZES="390x844,1280x800"; SHOTS — папка для скриншотов;
// THEMES="dark,light" — dark/light включаются системной темой, остальные (sakura, lavender, sketch, aqua) — настройкой
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { check, done, sleep } = require('./lib');

let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch (_) {
  console.log('puppeteer-core не установлен — пропускаю UI-тесты (npm i -D puppeteer-core)');
  process.exit(0);
}

const ROOT = path.join(__dirname, '..');
const PORT = 3900 + ((Math.random() * 500) | 0);
const BASE = 'http://127.0.0.1:' + PORT + '/';
const SHOTS = process.env.SHOTS || '';
const SIZES = (process.env.SIZES || '320x568,390x844,768x1024,1280x800,844x390').split(',').map(s => s.split('x').map(Number));
const THEMES = (process.env.THEMES || 'dark,light').split(',');
const FULL = '390x844'; // на этом размере — полный сценарий, на остальных — проверка вёрстки
const TONE = { light: 'light', dark: 'dark', sakura: 'light', lavender: 'dark', sketch: 'light', aqua: 'dark' };

function findBrowser() {
  const c = [process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.filter(Boolean).find(p => fs.existsSync(p));
}

let srv;
function startServer() {
  return new Promise((resolve, reject) => {
    srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { PORT, PERSIST: '0' }), stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    srv.stdout.on('data', d => { log += d; if (/localhost/.test(log)) resolve(); });
    srv.stderr.on('data', d => process.stderr.write(d));
    srv.on('exit', c => { if (!/localhost/.test(log)) reject(new Error('server exited ' + c)); });
  });
}

// langs/zone — языки браузера и часовой пояс (по умолчанию русский: сценарии сверяют русские тексты)
async function openPage(browser, w, h, theme, errors, tag, langs, zone) {
  const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
  const page = await ctx.newPage();
  await page.evaluateOnNewDocument(l => {
    Object.defineProperty(navigator, 'languages', { get: () => l, configurable: true });
    Object.defineProperty(navigator, 'language', { get: () => l[0], configurable: true });
  }, langs || ['ru-RU', 'ru']);
  if (page.emulateTimezone) await page.emulateTimezone(zone || 'Europe/Moscow');
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: w < 900 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: TONE[theme] || 'dark' }]);
  // Темы-сцены выбираются только в настройках: кладём выбор в хранилище до загрузки страницы
  if (theme !== 'dark' && theme !== 'light') {
    await page.evaluateOnNewDocument(t => { try { localStorage.setItem('twop_prefs', JSON.stringify({ v: 2, theme: t })); } catch (_) {} }, theme);
  }
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_|adsbygoogle|favicon/.test(m.text())) errors.push(tag + ' console: ' + m.text()); });
  page.on('dialog', d => { errors.push(tag + ' native dialog: ' + d.message()); d.accept(); });
  await page.setRequestInterception(true);
  page.on('request', r => (/googlesyndication|doubleclick|google/.test(r.url()) ? r.abort() : r.continue()));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof isOpen === 'function' && isOpen(), { timeout: 8000 });
  page.ctx = ctx;
  return page;
}

const H = {
  rect: (page, sel) => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; }),
  visible: (page, sel) => page.$eval(sel, el => !el.hidden && el.getBoundingClientRect().height > 0).catch(() => false),
  overflowX: page => page.evaluate(() => {
    const vw = innerWidth;
    const bad = [];
    document.querySelectorAll('#room:not([hidden]) *, #lobby:not([hidden]) *, .sheet:not([hidden]), .sheet:not([hidden]) *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.hand') || el.closest('[hidden]')) return;
      if (r.right > vw + 1 || r.left < -1) bad.push((el.id ? '#' + el.id : el.className && el.className.baseVal === undefined ? '.' + String(el.className).split(' ')[0] : el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    });
    return bad.slice(0, 6);
  }),
  // Можно ли нажать элемент: центр элемента не перекрыт другим слоем
  hittable: (page, sel) => page.$eval(sel, el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const top = document.elementFromPoint(x, y);
    return !!top && (top === el || el.contains(top));
  }).catch(() => false),
  state: page => page.evaluate(() => S && { kind: S.kind, me: S.me, spec: S.spec, code: S.code, winner: S.g ? S.g.winner : null, turn: S.g ? S.g.turn : null }),
  waitState: (page, fn, arg, ms) => page.waitForFunction(fn, { timeout: ms || 6000 }, arg),
  // Настоящий клик; если элемент перерисовали между поиском и кликом — ищем заново
  tap: async (page, sel) => {
    for (let i = 0; i < 4; i++) {
      try {
        const el = await page.$(sel);
        if (!el) return false;
        await el.click();
        return true;
      } catch (e) {
        if (!/detached|not clickable|not an Element/i.test(String(e))) throw e;
        await sleep(120);
      }
    }
    return false;
  }
};

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

// Открыть игру в комнате с ботом в обход выбора (для проверки вёрстки)
async function botGame(page, k, opts) {
  await page.evaluate((k, opts) => { send({ t: 'pick', k, opts, lang }); }, k, opts || null);
  await H.waitState(page, k => S && S.kind === k && S.g, k);
  await sleep(500);
}

async function layoutChecks(page, tag, w, h) {
  const ov = await H.overflowX(page);
  check(`${tag}: ничего не вылезает за край`, !ov.length, ov);
  const bar = await H.rect(page, '#bar').catch(() => null);
  if (bar) check(`${tag}: панель в экране`, bar.top >= 0 && bar.right <= w + 1, bar);
  // Бот-компаньон не закрывает ни кнопок, ни клеток, ни строки статуса
  const covered = await page.evaluate(() => {
    const bp = document.querySelector('.bp');
    if (!bp || bp.hidden || document.getElementById('room').hidden) return [];
    const r = bp.getBoundingClientRect();
    bp.style.visibility = 'hidden';
    const hits = new Set();
    for (let x = r.left + 2; x < r.right - 1; x += 4) for (let y = r.top + 2; y < r.bottom - 1; y += 4) {
      const el = document.elementFromPoint(x, y);
      const b = el && el.closest('button, [data-m], [data-sq], .cell, .card, input, a, .status-line, .plate, .opp');
      if (b && !b.closest('#bar')) hits.add(b.tagName.toLowerCase() + '.' + String(b.className).split(' ')[0]);
    }
    bp.style.visibility = '';
    return [...hits];
  });
  check(`${tag}: бот ничего не закрывает`, !covered.length, covered);
}

async function fullScenario(browser, theme, errors) {
  const [w, h] = [390, 844];
  const T = `${w}x${h} ${theme}`;
  const page = await openPage(browser, w, h, theme, errors, T);

  // Лобби
  check(`${T}: тема применена`, (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === theme);
  check(`${T}: тон темы`, (await page.evaluate(() => document.documentElement.getAttribute('data-tone'))) === TONE[theme]);
  check(`${T}: подключено`, (await page.$eval('#connDot', el => el.className)).includes('on'));
  check(`${T}: иконки отрисованы`, (await page.$$eval('[data-icon]', els => els.filter(e => !e.querySelector('svg')).length)) === 0);
  check(`${T}: пустой рекламный блок скрыт`, !(await H.visible(page, '#adLobby')));
  check(`${T}: бота в лобби нет`, await page.$eval('.bp', el => el.hidden));
  await page.type('#guest', 'Аня');
  check(`${T}: аватар по имени`, (await page.$eval('#avatar', el => el.textContent)) === 'А');
  await layoutChecks(page, T + ' лобби', w, h);
  await shot(page, `${theme}-${w}-01-lobby`);
  // Стеклянная панель лобби остаётся сверху при прокрутке (сначала дожидаемся конца её анимации появления)
  await page.waitForFunction(() => !document.querySelector('.topbar').getAnimations().some(a => a.playState === 'running'), { timeout: 3000 });
  await page.evaluate(() => { const l = document.getElementById('lobby'); l.scrollTop = 300; l.dispatchEvent(new Event('scroll')); });
  await sleep(150);
  const tb = await H.rect(page, '.topbar');
  check(`${T}: панель лобби прилипает сверху`, tb.top >= 0 && tb.top <= 24 && (await page.$eval('#lobby', el => el.classList.contains('scrolled'))), tb);
  await page.evaluate(() => { const l = document.getElementById('lobby'); l.scrollTop = 0; l.dispatchEvent(new Event('scroll')); });
  const fxOn = await page.$eval('.fx', el => getComputedStyle(el).display !== 'none');
  check(`${T}: лепестки/пузырьки только в темах-сценах`, fxOn === ['sakura', 'lavender', 'aqua'].includes(theme));

  // Настройки
  await page.click('[data-ui="settings"]');
  await sleep(450);
  const st = await H.rect(page, '#settingsSheet');
  check(`${T}: настройки на экране`, st.top >= 0 && st.bottom <= h, st);
  await shot(page, `${theme}-${w}-02-settings`);
  // Выбор темы: плитка меняет тему, тон и цвет строки браузера, выбор сохраняется
  const other = theme === 'aqua' ? 'sakura' : 'aqua';
  await page.click(`.themes button[data-v="${other}"]`);
  await sleep(750); // раскрытие темы кругом (View Transition): пока оно идёт, нажатия не доходят до страницы
  const th = await page.evaluate(() => ({ t: document.documentElement.getAttribute('data-theme'), tone: document.documentElement.getAttribute('data-tone'), bar: document.querySelector('meta[name="theme-color"]').content, saved: JSON.parse(localStorage.getItem('twop_prefs')).theme, on: document.querySelector('.themes button.on').dataset.v, pressed: document.querySelectorAll('.themes button[aria-pressed="true"]').length }));
  check(`${T}: тема выбирается плиткой`, th.t === other && th.tone === TONE[other] && th.saved === other && th.on === other && th.pressed === 1 && /^#[0-9a-f]{6}$/.test(th.bar), th);
  const st2 = await H.rect(page, '#settingsSheet');
  check(`${T}: настройки с плитками тем на экране`, st2.top >= 0 && st2.bottom <= h, st2);
  await page.click(`.themes button[data-v="${theme === 'dark' || theme === 'light' ? 'auto' : theme}"]`);
  await sleep(750);
  check(`${T}: тема возвращается`, (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === theme);
  check(`${T}: язык по умолчанию — «Авто»`, (await page.$eval('.seg[data-pref="lang"] button.on', el => el.dataset.v)) === 'auto');
  check(`${T}: линза переключателя под выбранным пунктом`, await page.$eval('.seg[data-pref="lang"]', el => { const b = el.querySelector('button.on'); return el.classList.contains('thumbed') && parseFloat(el.style.getPropertyValue('--tx')) === b.offsetLeft && parseFloat(el.style.getPropertyValue('--tw')) === b.offsetWidth; }));
  await page.click('.seg[data-pref="lang"] button[data-v="en"]');
  await sleep(150);
  check(`${T}: язык переключается`, (await page.$eval('#quickPlay b', el => el.textContent)) === 'Quick match');
  await page.click('.seg[data-pref="lang"] button[data-v="auto"]');
  await sleep(150);
  check(`${T}: «Авто» возвращает язык браузера`, (await page.$eval('#quickPlay b', el => el.textContent)) === 'Быстрая игра');
  await page.mouse.click(w / 2, 16);
  await sleep(300);
  check(`${T}: настройки закрываются по фону`, !(await H.visible(page, '#settingsSheet')) && !(await H.visible(page, '#scrim')));

  // Правила из списка игр
  await page.click('.grow-row[data-guide="pk"]');
  await sleep(450);
  const gs = await H.rect(page, '#guideSheet');
  check(`${T}: правила «Похода» открываются из списка`, gs.top >= 0 && gs.bottom <= h && (await page.$eval('#guideTitle', el => el.textContent)) === 'Я иду в поход', gs);
  check(`${T}: в правилах «Похода» есть пример`, (await page.$eval('#guideBody', el => el.textContent)).includes('Маши'));
  await shot(page, `${theme}-${w}-02b-guide`);
  await page.click('#guideTabs [data-guide="bs"]');
  await sleep(250);
  check(`${T}: правила переключаются вкладками`, (await page.$eval('#guideTitle', el => el.textContent)) === 'Морской бой');
  await page.click('[data-ui="guideClose"]');
  await sleep(250);
  check(`${T}: правила закрываются`, !(await H.visible(page, '#guideSheet')) && !(await H.visible(page, '#scrim')));

  // Поиск соперника
  await page.click('#quickPlay');
  await sleep(500);
  const mm = await H.rect(page, '#mmSheet');
  check(`${T}: поиск соперника на экране`, mm.top >= 0 && mm.bottom <= h, mm);
  await shot(page, `${theme}-${w}-03-search`);
  await page.click('#cancelMm');
  await sleep(300);

  // Комната с ботом → меню
  await page.click('#soloPlay');
  await H.waitState(page, () => S && S.isBot);
  await sleep(500);
  check(`${T}: меню игр`, await H.visible(page, '#menu'));
  check(`${T}: недоступные боту игры приглушены`, (await page.$$eval('.tile.off', els => els.map(e => e.dataset.k))).join() === 'pk,pt');
  await layoutChecks(page, T + ' меню', w, h);
  check(`${T}: в комнате фон неподвижен`, await page.$eval('.fx', el => getComputedStyle(el).display === 'none'));
  await shot(page, `${theme}-${w}-04-menu`);

  // Бот-компаньон: виден в комнате с ботом, здоровается по-русски, от ударов злится до ярости
  const bpr = await H.rect(page, '.bp');
  check(`${T}: бот виден`, !(await page.$eval('.bp', el => el.hidden)) && bpr.w > 20 && bpr.top > 0 && bpr.right <= w, bpr);
  const hello = await page.$eval('.bp-say', el => el.hidden ? '' : el.textContent);
  check(`${T}: бот здоровается на языке интерфейса`, /[а-яё]/i.test(hello), hello);
  check(`${T}: бот нарисован`, (await page.$$eval('.bp rect', els => els.length)) > 100);
  const moods = await page.evaluate(() => ['idle', 'think', 'greet', 'happy', 'meh', 'sad', 'angry', 'rage'].filter(m => BotPal.mood(m) && document.querySelector('.bp').getAttribute('data-mood') === m).length);
  check(`${T}: все настроения бота`, moods === 8, moods);
  await page.evaluate(() => BotPal.mood('idle'));
  for (let i = 0; i < 6; i++) { await page.click('.bp'); await sleep(60); }
  check(`${T}: от шести ударов бот в ярости`, (await page.$eval('.bp', el => el.getAttribute('data-mood'))) === 'rage');
  check(`${T}: бот отвечает на удар`, (await page.$eval('.bp-say', el => el.hidden ? '' : el.textContent)).length > 0);
  check(`${T}: удар виден`, await page.$eval('.bp-pow', el => !el.hidden));
  await shot(page, `${theme}-${w}-04b-bot-rage`);

  // Крестики-нолики до конца
  await page.click('.tile[data-k="ttt"]');
  await H.waitState(page, () => S && S.kind === 'ttt');
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => S.g.winner !== null)) break;
    await H.tap(page, '.cell[data-m]');
    await sleep(800);
  }
  await H.waitState(page, () => S.g.winner !== null);
  await sleep(500);
  const over = await H.rect(page, '#over');
  check(`${T}: итог партии на экране`, over.top > 0 && over.bottom <= h, over);
  check(`${T}: кнопка реванша нажимается`, await H.hittable(page, '#btnAgain'));
  await shot(page, `${theme}-${w}-05-ttt-over`);

  // Реванш с ботом: бот соглашается сразу
  await page.click('#btnAgain');
  await H.waitState(page, () => S.g && S.g.winner === null);
  check(`${T}: реванш с ботом начинается`, true);

  // Дурак: выбор варианта
  await page.click('#moreBtn');
  await sleep(350);
  await shot(page, `${theme}-${w}-06-more`);
  await page.click('[data-more="toMenu"]');
  await sleep(300);
  check(`${T}: «Другая игра» посреди партии спрашивает`, await H.visible(page, '#askSheet'));
  await page.click('#askYes');
  await H.waitState(page, () => S && !S.kind);
  await page.click('.tile[data-k="durak"]');
  await sleep(350);
  check(`${T}: выбор варианта дурака`, await H.visible(page, '#askSheet'));
  await shot(page, `${theme}-${w}-07-durak-variant`);
  await page.click('#askBtns button:nth-child(2)'); // переводной
  await H.waitState(page, () => S && S.kind === 'durak');
  await sleep(900);
  check(`${T}: переводной включён`, await page.evaluate(() => S.g.transfer === true));
  await layoutChecks(page, T + ' дурак', w, h);
  const hand = await H.rect(page, '.hand');
  check(`${T}: рука внизу экрана`, hand.bottom <= h + 1 && hand.top > h / 2, hand);
  await shot(page, `${theme}-${w}-08-durak`);
  // ходим картой, если можем
  // (бот может успеть отбиться и сказать «Бито» — стол очистится, поэтому проверяем, что карта ушла из руки)
  const played = await page.$eval('.hand .card.ok', el => el.getAttribute('data-card')).catch(() => null);
  if (played && await H.tap(page, `.hand .card[data-card="${played}"]`)) {
    await sleep(300);
    if (await H.visible(page, '#askSheet')) await H.tap(page, '#askBtns button'); // перевести или отбиться
    const ok = await H.waitState(page, rs => { const p = rs.split('-').map(Number); return !S.g.hand.some(c => c.r === p[0] && c.s === p[1]); }, played).then(() => true, () => false);
    check(`${T}: карта сыграна`, ok, played);
    await sleep(300);
    await shot(page, `${theme}-${w}-09-durak-move`);
  }
  // Большая рука: первая карта доступна прокруткой
  await page.evaluate(() => {
    const hand = [];
    for (let s = 0; s < 4; s++) for (let r = 6; r <= 11; r++) hand.push({ r, s });
    S = Object.assign({}, S, { g: Object.assign({}, S.g, { hand }) });
    render();
  });
  await sleep(600);
  const hi = await page.evaluate(() => {
    const h = document.querySelector('.hand');
    h.scrollLeft = 0;
    const f = h.firstElementChild.getBoundingClientRect(), hr = h.getBoundingClientRect();
    return { firstLeft: Math.round(f.left), handLeft: Math.round(hr.left) };
  });
  check(`${T}: 24 карты — первая не обрезана`, hi.firstLeft >= hi.handLeft, hi);
  await shot(page, `${theme}-${w}-10-durak-bighand`);

  // Шахматы
  await page.evaluate(() => send({ t: 'menu' }));
  await H.waitState(page, () => S && !S.kind);
  await page.click('.tile[data-k="chess"]');
  await H.waitState(page, () => S && S.kind === 'chess');
  await sleep(400);
  const board = await H.rect(page, '.chess-board');
  check(`${T}: доска квадратная и в экране`, Math.abs(board.w - board.h) <= 2 && board.right <= w && board.bottom <= h, board);
  check(`${T}: глиф пешки текстовый (FE0E)`, (await page.$eval('.sq[data-sq="52"] .pc', el => el.textContent)).endsWith('\uFE0E'));
  await page.click('.sq[data-sq="52"]');
  await sleep(200);
  check(`${T}: подсветка ходов`, (await page.$$('.sq.mv')).length === 2);
  await shot(page, `${theme}-${w}-11-chess-select`);
  await page.click('.sq[data-sq="36"]');
  await H.waitState(page, () => S.g.turn === 0 && S.g.ply >= 2);
  await sleep(300);
  check(`${T}: бот ответил в шахматах`, true);
  await shot(page, `${theme}-${w}-12-chess`);
  // Диалог превращения (подменяем позицию на клиенте — проверяем только интерфейс)
  await page.evaluate(() => {
    const b = new Array(64).fill(null);
    b[8] = { t: 'p', c: 0 }; b[60] = { t: 'k', c: 0 }; b[4 + 0] = null; b[7] = { t: 'k', c: 1 };
    S = Object.assign({}, S, { g: Object.assign({}, S.g, { b, turn: 0, legalMoves: [{ from: 8, to: 0 }], last: null, inCheck: false }) });
    chessSelected = null; render();
  });
  await page.click('.sq[data-sq="8"]');
  await sleep(150);
  await page.click('.sq[data-sq="0"]');
  await sleep(400);
  check(`${T}: выбор фигуры при превращении`, (await page.$$('#askBtns.promo button')).length === 4);
  await shot(page, `${theme}-${w}-13-promo`);
  await page.mouse.click(w / 2, 16);
  await sleep(200);
  check(`${T}: превращение можно отменить`, !(await H.visible(page, '#askSheet')));
  // Сдача
  await page.evaluate(() => send({ t: 'menu' }));
  await H.waitState(page, () => S && !S.kind);
  await page.click('.tile[data-k="chess"]');
  await H.waitState(page, () => S && S.kind === 'chess' && S.g.winner === null);
  await sleep(300);
  await page.click('[data-ui="resign"]');
  await sleep(300);
  await page.click('#askYes');
  await H.waitState(page, () => S.g.winner === 1);
  await sleep(400);
  check(`${T}: сдача — поражение`, (await page.$eval('#res', el => el.textContent)).length > 0 && (await page.$eval('#resIcon', el => el.className)).includes('lose'));
  check(`${T}: бот злорадствует после сдачи`, (await page.$eval('.bp', el => el.getAttribute('data-mood'))) === 'happy' && (await page.$eval('.bp-say', el => el.hidden ? '' : el.textContent)).length > 0);
  await shot(page, `${theme}-${w}-14-resign`);

  // Остальные игры — вёрстка
  for (const k of ['c4', 'memo', 'wd', 'rps']) {
    await page.evaluate(() => send({ t: 'menu' }));
    await H.waitState(page, () => S && !S.kind);
    await botGame(page, k);
    await layoutChecks(page, `${T} ${k}`, w, h);
    await shot(page, `${theme}-${w}-15-${k}`);
  }
  // Мемори: открываем две карты
  await page.evaluate(() => send({ t: 'menu' }));
  await H.waitState(page, () => S && !S.kind);
  await botGame(page, 'memo');
  for (let n = 0; n < 2; n++) { // после каждого клика список перерисовывается — ищем заново
    await H.tap(page, '.memo-card.closed[data-m]');
    await sleep(300);
  }
  check(`${T}: мемори открывает карты`, (await page.$$('.memo-card.open, .memo-card.found')).length >= 2);
  await shot(page, `${theme}-${w}-16-memo-open`);

  // «Поход»: на экране подготовки есть краткие правила и ссылка на подробные
  check(`${T}: «Поход» — правила на экране подготовки`, await page.evaluate(() => RENDER.pk({ phase: 'prep', ready: [false, false, null, null], mine: null }).indexOf('data-guide="pk"') >= 0));

  // Морской бой: расстановка, поворот, бой
  await page.evaluate(() => send({ t: 'menu' }));
  await H.waitState(page, () => S && !S.kind);
  await page.click('.tile[data-k="bs"]');
  await H.waitState(page, () => S && S.kind === 'bs' && S.g.phase === 'place');
  await sleep(400);
  await layoutChecks(page, T + ' морской бой: расстановка', w, h);
  await shot(page, `${theme}-${w}-16a-bs-place`);
  check(`${T}: морской бой — кнопка правил в панели`, await H.visible(page, '#guideBtn'));
  await page.click('#guideBtn');
  await sleep(350);
  check(`${T}: из игры открываются её правила`, (await page.$eval('#guideTitle', el => el.textContent)) === 'Морской бой');
  await page.keyboard.press('Escape');
  await sleep(250);
  // Выбираем однопалубный и двигаем в свободную клетку
  const moved = await page.evaluate(() => {
    const ships = S.g.boards[S.me].ships;
    const one = ships.filter(s => s.n === 1)[0];
    for (let i = 0; i < 100; i++) {
      const cand = { n: 1, r: (i / 10) | 0, c: i % 10, v: false };
      if (bsFits(ships, cand, one.k) && !(cand.r === one.r && cand.c === one.c)) return { k: one.k, i };
    }
    return null;
  });
  await page.click(`.bc[data-bss="${moved.k}"]`);
  await sleep(150);
  check(`${T}: корабль выбирается`, (await page.$$('.bc.ship.sel')).length === 1);
  await page.click(`.bc[data-bsc="${moved.i}"]`);
  const movedOk = await H.waitState(page, m => { const s = S.g.boards[S.me].ships.filter(x => x.k === m.k)[0]; return s && s.r * 10 + s.c === m.i; }, moved).then(() => true, () => false);
  check(`${T}: корабль передвинут`, movedOk, moved);
  const four = await page.evaluate(() => S.g.boards[S.me].ships.filter(s => s.n === 4)[0]);
  await page.click(`.bc[data-bss="${four.k}"]`);
  await sleep(120);
  await page.click('[data-ui="bsRotate"]');
  await sleep(500);
  const four2 = await page.evaluate(k => S.g.boards[S.me].ships.filter(s => s.k === k)[0], four.k);
  const err = await page.$eval('#toast', el => el.classList.contains('on') ? el.textContent : '');
  check(`${T}: поворот — повернулся или объяснил, почему нельзя`, four2.v !== four.v || err === 'Сюда корабль не встанет', { four, four2, err });
  await page.click('button[data-m=\'{"t":"bs_ready"}\']');
  await H.waitState(page, () => S.g.phase === 'play', null, 8000);
  await sleep(500);
  await layoutChecks(page, T + ' морской бой: бой', w, h);
  const eb = await H.rect(page, '.bs-main .bs-board'), mb = await H.rect(page, '.bs-side .bs-board');
  check(`${T}: оба поля помещаются без прокрутки`, eb.right <= w && mb.bottom <= h && eb.w >= 280, { eb, mb });
  for (let n = 0; n < 4; n++) {
    await H.waitState(page, () => S.g.winner !== null || S.g.turn === S.me, null, 15000);
    if (await page.evaluate(() => S.g.winner !== null)) break;
    const before = await page.evaluate(() => S.g.boards[1 - S.me].shots.filter(Boolean).length);
    await H.tap(page, '.bc.can');
    await H.waitState(page, b => S.g.boards[1 - S.me].shots.filter(Boolean).length > b, before);
  }
  check(`${T}: выстрелы засчитываются`, await page.evaluate(() => S.g.boards[1 - S.me].shots.some(Boolean)));
  await shot(page, `${theme}-${w}-16b-bs-battle`);

  // Чат
  await page.click('#chatBtn');
  await sleep(300);
  await page.type('#chIn', 'привет');
  await page.keyboard.press('Enter');
  await sleep(400);
  check(`${T}: сообщение в чате`, (await page.$$eval('#cList .cm', els => els.length)) === 1);
  const dr = await H.rect(page, '#drawer');
  check(`${T}: чат в экране`, dr.top >= 0 && dr.bottom <= h && dr.right <= w, dr);
  await shot(page, `${theme}-${w}-17-chat`);
  await page.click('[data-ui="cclose"]');

  // Выход
  await page.click('#leaveBtn');
  await sleep(300);
  if (await H.visible(page, '#askSheet')) await page.click('#askYes');
  await sleep(500);
  check(`${T}: выход в лобби`, await H.visible(page, '#lobby'));
  check(`${T}: ссылка очищена`, await page.evaluate(() => !location.search));

  // Комната с другом + зритель
  await page.click('#create');
  await H.waitState(page, () => S && S.code && !S.isBot);
  await sleep(300);
  check(`${T}: экран ожидания`, await H.visible(page, '#wait'));
  await layoutChecks(page, T + ' ожидание', w, h);
  await shot(page, `${theme}-${w}-18-wait`);
  const roomCode = await page.evaluate(() => S.code);

  // Запасной вариант «Пригласить» без navigator.share и буфера обмена
  await page.evaluate(() => {
    try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (_) {}
    try { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); } catch (_) {}
    document.execCommand = () => false;
  });
  await page.click('#share');
  await sleep(350);
  const sh = await page.evaluate(() => ({ vis: !document.getElementById('askSheet').hidden, val: document.getElementById('askInput').value }));
  check(`${T}: ссылка показана, если поделиться нечем`, sh.vis && /\?room=[A-Z]{4}$/.test(sh.val), sh);
  await page.click('#askYes');
  await sleep(200);

  const p2 = await openPage(browser, w, h, theme, errors, T + ' guest');
  await p2.type('#guest', 'Боря');
  await p2.type('#codeIn', roomCode);
  await p2.click('#join');
  await H.waitState(p2, () => S && S.me === 1);
  await H.waitState(page, () => S && S.peers[1]);
  await sleep(300);
  check(`${T}: у хоста кнопка «Начать»`, await H.visible(page, '#startRoomBtn'));
  check(`${T}: у гостя подсказка`, await H.visible(p2, '#guestWaitHint'));
  await page.click('#startRoomBtn');
  await H.waitState(p2, () => S && S.inMenu);
  await H.waitState(page, () => S && S.inMenu && !document.getElementById('menu').hidden);
  await H.tap(page, '.tile[data-k="ttt"]');
  await H.waitState(p2, () => S && S.kind === 'ttt');

  const p3 = await openPage(browser, w, h, theme, errors, T + ' spec');
  await p3.goto(BASE + '?room=' + roomCode, { waitUntil: 'load' });
  await H.waitState(p3, () => S && S.spec, null, 8000);
  await sleep(400);
  check(`${T}: зритель видит партию`, await p3.evaluate(() => S.kind === 'ttt' && !!document.querySelector('.spec-pill')));
  check(`${T}: зрителю не дают ходить`, (await p3.$$('.cell[data-m]')).length === 0);
  await shot(p3, `${theme}-${w}-19-spectator`);
  check(`${T}: игроки видят зрителя`, (await page.$eval('#oppn', el => el.textContent)).includes('зр'));

  // Играем до конца: хост и гость по очереди
  for (let i = 0; i < 12; i++) {
    const s1 = await H.state(page);
    if (s1.winner !== null) break;
    const who = s1.turn === s1.me ? page : p2;
    await H.tap(who, '.cell[data-m]');
    await sleep(350);
  }
  await H.waitState(page, () => S.g.winner !== null);
  await H.waitState(p3, () => S.g.winner !== null);
  await sleep(300);
  // Реванш по согласию
  await page.click('#btnAgain');
  await H.waitState(p2, () => S.rematch && S.rematch.length === 1);
  await sleep(200);
  check(`${T}: сопернику показано предложение реванша`, await H.visible(p2, '#rematchNote'));
  check(`${T}: хост ждёт`, await page.$eval('#btnAgain', el => el.disabled));
  await shot(p2, `${theme}-${w}-20-rematch-offer`);
  await p2.click('#btnAgain');
  await H.waitState(page, () => S.g && S.g.winner === null);
  check(`${T}: реванш начался`, true);

  for (const p of [p2, p3, page]) await p.ctx.close();
}

// Автоопределение языка: по браузеру и по часовому поясу; англоязычный гость сразу видит английский
async function langScenario(browser, errors) {
  const T = 'язык';
  const en = await openPage(browser, 390, 844, 'dark', errors, T + ' en', ['en-US', 'en'], 'America/New_York');
  check(`${T}: английский браузер → английский интерфейс`, (await en.$eval('#quickPlay b', el => el.textContent)) === 'Quick match' && (await en.evaluate(() => document.documentElement.lang)) === 'en');
  check(`${T}: страница видна после перевода`, await en.evaluate(() => getComputedStyle(document.body).visibility === 'visible'));
  check(`${T}: английский манифест`, (await en.$eval('link[rel="manifest"]', el => el.getAttribute('href'))) === 'manifest.en.webmanifest');
  await en.click('[data-ui="settings"]');
  await sleep(300);
  check(`${T}: в настройках выбрано «Auto»`, (await en.$eval('.seg[data-pref="lang"] button.on', el => el.textContent)) === 'Auto');
  await en.keyboard.press('Escape');
  await sleep(300);
  // Бот говорит на языке интерфейса
  await en.click('#soloPlay');
  await H.waitState(en, () => S && S.isBot);
  await sleep(400);
  const said = await en.$eval('.bp-say', el => el.hidden ? '' : el.textContent);
  check(`${T}: бот говорит по-английски`, /[a-z]/i.test(said) && !/[а-яё]/i.test(said), said);
  check(`${T}: подпись бота по-английски`, (await en.$eval('.bp', el => el.getAttribute('aria-label'))) === 'Bot. Tap to bonk');
  await en.ctx.close();
  const tz = await openPage(browser, 390, 844, 'dark', errors, T + ' tz', ['fr-FR', 'fr'], 'Asia/Almaty');
  check(`${T}: французский браузер в Алматы → русский`, (await tz.$eval('#quickPlay b', el => el.textContent)) === 'Быстрая игра');
  await tz.ctx.close();
  const de = await openPage(browser, 390, 844, 'dark', errors, T + ' de', ['de-DE', 'de'], 'Europe/Berlin');
  check(`${T}: немецкий браузер в Берлине → английский`, (await de.$eval('#quickPlay b', el => el.textContent)) === 'Quick match');
  // Политика конфиденциальности — на том же языке
  await de.goto(BASE + 'privacy.html', { waitUntil: 'load' });
  check(`${T}: политика на английском`, await de.evaluate(() => document.documentElement.getAttribute('data-lang') === 'en' && !!document.querySelector('article[lang="en"]').offsetHeight && !document.querySelector('article[lang="ru"]').offsetHeight));
  await de.ctx.close();
}

async function sweep(browser, w, h, theme, errors) {
  const T = `${w}x${h} ${theme}`;
  const page = await openPage(browser, w, h, theme, errors, T);
  await layoutChecks(page, T + ' лобби', w, h);
  check(`${T}: главные кнопки видны`, (await H.hittable(page, '#quickPlay')) || h < 500);
  await shot(page, `${theme}-${w}x${h}-lobby`);
  await page.click('#soloPlay');
  await H.waitState(page, () => S && S.isBot);
  await sleep(350);
  await layoutChecks(page, T + ' меню', w, h);
  await shot(page, `${theme}-${w}x${h}-menu`);
  for (const [k, opts] of [['durak', { transfer: true }], ['chess'], ['bs'], ['ttt'], ['c4'], ['memo'], ['wd'], ['rps']]) {
    if (k !== 'durak') { await page.evaluate(() => send({ t: 'menu' })); await H.waitState(page, () => S && !S.kind); }
    await botGame(page, k, opts);
    await layoutChecks(page, `${T} ${k}`, w, h);
    if (k === 'durak') {
      const hand = await H.rect(page, '.hand');
      check(`${T}: рука дурака в экране`, hand.bottom <= h + 1, hand);
      const tbl = await H.rect(page, '.table');
      check(`${T}: стол не налезает на руку`, tbl.bottom <= hand.top + 20, { tbl, hand });
    }
    if (k === 'chess') {
      const b = await H.rect(page, '.chess-board');
      check(`${T}: доска в экране`, b.bottom <= h + 1 && b.right <= w + 1 && b.w >= 200, b);
      const ga = await H.rect(page, '.game-actions');
      check(`${T}: кнопки «Ничья/Сдаться» в экране`, ga.bottom <= h + 1 && ga.right <= w + 1, ga);
    }
    if (k === 'bs') {
      await shot(page, `${theme}-${w}x${h}-bs-place`);
      await page.evaluate(() => send({ t: 'bs_ready' }));
      await H.waitState(page, () => S.g.phase === 'play', null, 8000);
      await sleep(500);
      await layoutChecks(page, `${T} bs: бой`, w, h);
      const eb = await H.rect(page, '.bs-main .bs-board'), mb = await H.rect(page, '.bs-side .bs-board');
      check(`${T}: поля морского боя в ширину экрана`, eb.right <= w + 1 && mb.right <= w + 1 && eb.w >= 200, { eb, mb });
      // На маленьком 320×568 своё поле можно докрутить, на остальных экранах оба поля видны целиком
      if (w > 320) check(`${T}: поля морского боя в высоту экрана`, eb.bottom <= h + 1 && mb.bottom <= h + 1, { eb, mb });
    }
    await shot(page, `${theme}-${w}x${h}-${k}`);
  }
  // Итог партии не закрывает игру целиком и помещается
  await page.click('#moreBtn'); await sleep(300);
  await page.click('[data-more="resign"]'); await sleep(300);
  await page.click('#askYes');
  await H.waitState(page, () => S.g.winner !== null);
  await sleep(450);
  const ov = await H.rect(page, '#over');
  check(`${T}: итог в экране`, ov.top >= 0 && ov.bottom <= h + 1, ov);
  await shot(page, `${theme}-${w}x${h}-over`);
  await page.ctx.close();
}

(async () => {
  const exe = findBrowser();
  if (!exe) { console.log('Не найден Chrome/Edge — укажите BROWSER=путь'); process.exit(0); }
  await startServer();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  try {
    await langScenario(browser, errors);
    for (const theme of THEMES) {
      if (SIZES.some(s => s.join('x') === FULL)) await fullScenario(browser, theme, errors);
      for (const [w, h] of SIZES) if (`${w}x${h}` !== FULL) await sweep(browser, w, h, theme, errors);
    }
  } catch (e) {
    check('сценарий не упал', false, String(e && e.stack || e).split('\n').filter(l => !/node_modules/.test(l)).slice(0, 4).join(' | '));
  }
  check('нет ошибок JS и системных диалогов', !errors.length, errors.slice(0, 8));
  await browser.close();
  srv.kill();
  done();
})();
