'use strict';
// Экраны, отрисовка комнаты, обработчики и запуск приложения

let S = null; // состояние комнаты от сервера
let code = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 8) || null;
let lastGid = -1, mmSearching = false, leaving = false, lastSent = null, rememberedAt = 0;

const GAME_ORDER = ['durak', 'chess', 'bs', 'ttt', 'c4', 'memo', 'wd', 'rps', 'pk', 'pt'];
const BOT_GAMES = ['durak', 'chess', 'bs', 'ttt', 'c4', 'rps', 'memo', 'wd'];
const MULTI_GAMES = ['durak', 'pk'];
const RESIGNABLE = ['chess', 'durak', 'bs', 'ttt', 'c4', 'rps', 'memo', 'wd'];
// Цвета значков игр: одна светлота и насыщенность, белый знак читается на любом
const GAME_TINT = { durak: '#ff6b85', chess: '#8b7bff', ttt: '#3ea6ff', c4: '#ffab2e', memo: '#ee6ad6', wd: '#1fc597', rps: '#5fc94a', bs: '#12b5cb', pk: '#ff8a4c', pt: '#b07bff' };

// ---------- Реклама ----------
// AdSense только на сайте: в приложении iOS он запрещён правилами Google (там нужен AdMob).
// Блок один — внизу главного экрана, после списка игр. По правилам AdSense объявления не ставят
// рядом с игровым полем и кнопками (случайные нажатия) и на экранах навигации вроде выбора игры.
// Подпись — только «Реклама» / «Advertisements»: другие подписи Google запрещает.
// Блок показывается, только если указан ID блока (data-ad-slot) из кабинета AdSense
const ADS = { client: 'ca-pub-2570542366619219', slots: { adLobby: '' } };
const isNativeApp = !!(window.IOSBridge && window.IOSBridge.isNative);

function loadAdsScript() {
  if (isNativeApp || !ADS.client || document.querySelector('script[src*="adsbygoogle"]')) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ADS.client;
  s.crossOrigin = 'anonymous';
  document.head.appendChild(s);
}
// Блок запускаем, только когда он виден (у скрытого нулевая ширина, и AdSense пишет ошибку),
// а рамку показываем, только если объявление загрузилось
function initAds() {
  if (isNativeApp) return;
  Object.keys(ADS.slots).forEach(id => {
    const slot = ADS.slots[id], box = $(id);
    if (!slot || !box || box.getAttribute('data-init') || !box.offsetWidth) return;
    box.setAttribute('data-init', '1');
    box.innerHTML = `<span class="ad-label" data-i18n="adLabel">${T('adLabel')}</span><div class="ad-box"><ins class="adsbygoogle" style="display:block" data-ad-client="${ADS.client}" data-ad-slot="${slot}" data-ad-format="horizontal" data-full-width-responsive="true"></ins></div>`;
    const ins = box.querySelector('ins');
    const sync = () => box.classList.toggle('filled', ins.getAttribute('data-ad-status') === 'filled');
    if (window.MutationObserver) new MutationObserver(sync).observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  });
}

// ---------- Комната и адрес ----------
function setUrlRoom(c) {
  try { history.replaceState(null, '', c ? '?room=' + c : location.pathname); } catch (_) {}
}
function rememberRoom() {
  if (!S || S.spec) return;
  const last = readJSON(LS, 'twop_last');
  if (last && last.code === S.code && last.kind === S.kind && Date.now() - rememberedAt < 30000) return;
  rememberedAt = Date.now();
  LS.set('twop_last', JSON.stringify({ code: S.code, at: Date.now(), kind: S.kind, bot: S.isBot }));
}
const forgetRoom = () => LS.del('twop_last');

const myName = () => $('guest').value.trim() || tr('Игрок', 'Player');
const joinRoom = () => { leaving = false; send({ t: 'join', code, token: tok, name: myName(), lang }); };
const seats = () => S.peers.map((on, i) => on ? i : -1).filter(i => i >= 0);
const gameRunning = () => !!(S && S.kind && S.g && S.g.winner === null);
const freeSeat = () => !!(S && !S.isBot && !gameRunning() && S.peers.indexOf(false) >= 0);

// Вызывается из core.js при открытии соединения
function onSocketOpen(hasJoin) {
  if (hasJoin) return;
  if (code && !leaving) joinRoom();
  else if (mmSearching) send({ t: 'mm_join', token: tok, name: myName(), lang });
}

function onServerMessage(m) {
  switch (m.t) {
    case 'replaced':
      replaced = true;
      if (S) resetToLobby(true);
      haptic('warning');
      toast(T('replaced'));
      return;
    case 'note':
      if (m.k === 'left' && S) { toast(T('playerLeft', m.name)); sfx.play('notify'); }
      return;
    case 'mm_waiting': mmSearching = true; showModal('mmSheet'); return;
    case 'mm_cancelled': mmSearching = false; hideModal('mmSheet'); return;
    case 'mm_matched':
      mmSearching = false;
      hideModal('mmSheet');
      haptic('success');
      sfx.play('turn');
      toast(T('matchFound'));
      return;
    case 'err': return handleErr(m);
    case 'chatlog': chat = m.log || []; renderChat(); return;
    case 'chat': return addChat(m.m);
    case 'left':
      leaving = false;
      if (S) resetToLobby();
      return;
    case 'state': {
      if (leaving) return;
      const prev = S;
      S = m;
      code = m.code;
      setUrlRoom(code);
      rememberRoom();
      feedback(prev, m);
      render();
      BotPal.update(prev, m);
      return;
    }
  }
}

function handleErr(m) {
  haptic('warning');
  sfx.play('error');
  if (m.c === 'no_room') {
    // Комнаты больше нет (перезапуск сервера, долгий простой) — возвращаемся в лобби
    const wasIn = !!S;
    code = null;
    setUrlRoom(null);
    forgetRoom();
    if (wasIn) resetToLobby(true);
    toast(wasIn ? T('roomGone') : errText(m.m), 'err');
    updateResume();
    return;
  }
  toast(errText(m.m), 'err');
  if (lastSent) {
    const el = $(lastSent.id);
    if (el && !el.value) el.value = lastSent.v;
    lastSent = null;
  }
  if (!S && code) { code = null; setUrlRoom(null); }
}

// Звук и вибрация на события соперника и конец партии
function myTurnIn(s) {
  const g = s.g;
  if (!g || g.winner !== null || s.me < 0) return false;
  if (['chess', 'ttt', 'c4', 'memo'].indexOf(s.kind) >= 0) return g.turn === s.me;
  if (s.kind === 'durak') return s.me === g.def ? g.table.some(x => !x.d) && !g.taking : s.me === g.att && !g.table.length;
  if (s.kind === 'bs') return g.phase === 'play' && g.turn === s.me;
  return false;
}
let overBuzzed = -1;
function feedback(prev, s) {
  if (!prev || prev.code !== s.code || !s.g) return;
  const g = s.g, pg = prev.g;
  if (prev.gid !== s.gid) { sfx.play('turn'); return; }
  if (!pg) return;
  if (pg.winner === null && g.winner !== null && overBuzzed !== s.gid) {
    overBuzzed = s.gid;
    const r = overResult(g);
    sfx.play(r.kind === 'win' ? 'win' : r.kind === 'lose' ? 'lose' : 'draw');
    if (r.kind === 'win') confetti();
    haptic(r.kind === 'win' ? 'success' : r.kind === 'lose' ? 'warning' : 'light');
    return;
  }
  if (s.kind === 'durak') {
    const n = x => x.table.length + x.table.filter(p => p.d).length;
    if (n(g) !== n(pg)) sfx.play('card');
  } else if (s.kind === 'memo' && g.opened.length !== pg.opened.length) sfx.play('card');
  else if (s.kind === 'bs' && g.last && JSON.stringify(g.last) !== JSON.stringify(pg.last)) {
    // Выстрел: всплеск, попадание или потопление; по своему кораблю — ещё и вибрация
    sfx.play(g.last.res === 'miss' ? 'splash' : 'boom');
    if (g.last.res !== 'miss' && g.last.by !== s.me && s.me >= 0) haptic(g.last.res === 'sunk' ? 'heavy' : 'medium');
  }
  if (myTurnIn(s) && !myTurnIn(prev)) {
    if (['chess', 'ttt', 'c4'].indexOf(s.kind) >= 0) sfx.play('move');
    if (s.kind === 'bs' && pg.phase === 'place') sfx.play('turn');
    haptic('light');
  }
}

// Короткий «прыжок» элемента при изменении (счёт, буква аватара): класс снимается и ставится заново
function bump(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

// Конфетти при победе: цвета игр, только CSS-анимация, без библиотек
function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  const colors = GAME_ORDER.map(k => GAME_TINT[k]);
  let h = '';
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() * 100).toFixed(1), delay = (Math.random() * 0.45).toFixed(2), dur = (1.7 + Math.random() * 1.3).toFixed(2);
    const rot = ((Math.random() * 2 - 1) * 540) | 0, dx = (Math.random() * 24 - 12).toFixed(1), round = i % 3 === 0;
    h += `<i style="left:${x}%;background:${colors[i % colors.length]};animation-delay:${delay}s;animation-duration:${dur}s;--rot:${rot}deg;--dx:${dx}vw${round ? ';border-radius:50%;height:8px' : ''}"></i>`;
  }
  box.innerHTML = h;
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3600);
}

// ---------- Отрисовка ----------
function showScreen(name) {
  $('lobby').hidden = name !== 'lobby';
  $('room').hidden = name !== 'room';
  document.body.classList.toggle('in-room', name === 'room');
  if (name === 'lobby') initAds();
}

function render() {
  if (!S) return;
  showScreen('room');
  const g = S.g;
  const active = seats();
  renderBar(active);

  const offline = active.filter(i => i !== S.me && !S.on[i]).map(pname);
  $('offNote').hidden = !offline.length;
  if (offline.length) $('offNote').innerHTML = icon('wifiOff') + `<span>${esc(T('offline', offline.join(', ')))}</span>`;

  const inMenuOrGame = S.inMenu || S.isBot || !!S.kind;
  $('wait').hidden = inMenuOrGame;
  $('menu').hidden = !inMenuOrGame || !!S.kind;
  $('board').hidden = !S.kind;
  if (!$('wait').hidden) renderWait();
  if (!$('menu').hidden) renderMenu(active.length);
  renderOver();

  if (!S.kind) { $('board').innerHTML = ''; return; }
  if (S.gid !== lastGid) {
    P = new Set();
    lastGid = S.gid;
    chessSelected = null;
    pkTarget = null;
    bsSel = null;
    cvClear();
  }
  cur = new Set();
  const keep = qsa('input', $('board')).map(i => [i.id, i.value, document.activeElement === i]);
  $('board').className = 'board-' + S.kind + (g && g.winner !== null ? ' over' : '');
  $('board').innerHTML = RENDER[S.kind](g);
  keep.forEach(k => {
    const el = $(k[0]);
    if (el) { el.value = k[1]; if (k[2]) el.focus(); }
  });
  const host = $('cvHost');
  if (host) host.appendChild(cv);
  const ch = $('chat');
  if (ch) ch.scrollTop = ch.scrollHeight;
  P = cur;
}

function renderBar(active) {
  const me = S.me;
  $('barTitle').textContent = S.kind ? I18N[lang].games[S.kind][0] : S.isBot ? T('soloPlay') : `${T('room')} ${S.code}`;
  let sub, on = true;
  if (S.spec) sub = `${T('spectator')} · ${active.map(pname).join(', ')}`;
  else if (active.length > 2) sub = T('players', active.length);
  else {
    const opp = active.filter(i => i !== me)[0];
    if (opp === undefined) { sub = T('waitingPlayer'); on = false; }
    else { sub = pname(opp); on = !!S.on[opp]; }
  }
  if (S.specs && S.specs.length && !S.spec) sub += ` · ${S.specs.length}${' '}${tr('зр.', 'watching')}`;
  $('oppn').textContent = sub;
  $('guideBtn').hidden = !S.kind;
  $('dot').className = 'dot ' + (on ? 'on' : 'off');
  const a = me >= 0 ? me : active[0], b = active.filter(i => i !== a)[0];
  const showScore = S.kind || S.score.some(x => x > 0);
  $('score').hidden = !showScore || active.length < 2;
  const sc = active.length > 2 ? `${T('you')} ${S.score[a] || 0}` : `${S.score[a] || 0} : ${b === undefined ? 0 : S.score[b] || 0}`;
  if ($('score').textContent !== sc) {
    const had = $('score').textContent;
    $('score').textContent = sc;
    if (had) bump($('score'));
  }
}

function renderWait() {
  if ($('wcode').getAttribute('data-c') !== S.code) {
    $('wcode').innerHTML = S.code.split('').map(ch => `<span>${esc(ch)}</span>`).join('');
    $('wcode').setAttribute('data-c', S.code);
  }
  const rows = [];
  for (let i = 0; i < 4; i++) {
    if (S.peers[i]) {
      const role = !S.on[i] ? `<span class="tag warn">${icon('wifiOff')}${T('offlineShort')}</span>` : i === 0 ? `<span class="tag">${icon('crown')}${T('host')}</span>` : '';
      rows.push(`<div class="player">${avatar(S.names[i], i)}<span class="pname">${esc(S.names[i])}${i === S.me ? ` <small>(${T('you').toLowerCase()})</small>` : ''}</span>${role}</div>`);
    } else {
      rows.push(`<div class="player empty"><span class="avatar ghost">${icon('user')}</span><span class="pname">${i < 2 ? T('waitingPlayer') : T('optionalSeat')}</span></div>`);
    }
  }
  $('waitPlayersList').innerHTML = rows.join('');
  const both = S.peers.filter(Boolean).length >= 2, host = S.me === 0;
  $('startRoomBtn').hidden = !both || !host;
  $('guestWaitHint').hidden = !both || host || S.spec;
}

function renderMenu(count) {
  const spec = S.spec;
  $('menuHint').hidden = !spec;
  if (spec) $('menuHint').innerHTML = esc(T('specWaiting')) + (freeSeat() ? ` · <button class="link" data-m='{"t":"sit"}'>${T('sit')}</button>` : '');
  const html = GAME_ORDER.map(k => {
    const gi = I18N[lang].games[k];
    const ok = !spec && (S.isBot ? BOT_GAMES.indexOf(k) >= 0 : count > 2 ? MULTI_GAMES.indexOf(k) >= 0 : true);
    // Недоступная игра объясняет почему: только с друзьями (в игре с ботом) или только вдвоём (в комнате 3–4 игрока)
    const tags = !ok && !spec ? `<i class="tag">${S.isBot ? T('tagFriends') : T('tagDuo')}</i>`
      : (!S.isBot && BOT_GAMES.indexOf(k) >= 0 ? `<i class="tag" title="${T('tagBot')}">${icon('cpu')}</i>` : '') +
        (MULTI_GAMES.indexOf(k) >= 0 ? `<i class="tag">${T('tagMulti')}</i>` : '');
    return `<button class="tile${ok ? '' : ' off'}" data-k="${k}" style="--tint:${GAME_TINT[k]}">
      <span class="tile-ico">${icon('g_' + k)}</span>
      <span class="tile-txt"><b>${esc(gi[0])}</b><small>${esc(gi[1])}</small></span>
      <span class="tile-tags">${tags}</span></button>`;
  }).join('');
  // Без изменений не перерисовываем: иначе любое сообщение сервера подменяет плитку под пальцем
  if (html !== renderMenu.last || !$('tiles').firstChild) { $('tiles').innerHTML = html; renderMenu.last = html; }
}

const DRAW_SUB = () => DRAW_REASON[lang];
function overResult(g) {
  const me = S.me, k = S.kind, w = g.winner;
  const resigned = g.resigned !== undefined && g.resigned !== null ? g.resigned : null;
  if (me < 0) {
    if (w === -1) return { title: T('draw'), sub: k === 'chess' && g.draw ? DRAW_SUB()[g.draw] : '', kind: 'draw' };
    return { title: tr(`Победа: ${pname(w)}`, `${pname(w)} wins`), sub: k === 'durak' && g.fool >= 0 ? tr(`В дураках — ${pname(g.fool)}`, `${pname(g.fool)} is the fool`) : '', kind: 'info' };
  }
  if (k === 'durak') {
    if (w === -1) return { title: T('draw'), sub: tr('Все вышли одновременно', 'Everyone finished together'), kind: 'draw' };
    if (g.fool === me) return { title: tr('Вы в дураках', 'You’re the fool'), sub: resigned === me ? T('resignedYou') : '', kind: 'lose' };
    if (w === me) return { title: T('win'), sub: resigned !== null ? T('resignedOpp', pname(resigned)) : tr('Вы первым избавились от карт', 'You were first to get rid of your cards'), kind: 'win' };
    return { title: tr('Вы выбрались', 'You’re safe'), sub: tr(`В дураках — ${pname(g.fool)}`, `${pname(g.fool)} is the fool`), kind: 'win' };
  }
  if (w === -1) {
    if (k === 'pk') return { title: T('gameOver'), sub: tr('Категории раскрыты', 'Categories revealed'), kind: 'info' };
    return { title: T('draw'), sub: k === 'chess' && g.draw ? DRAW_SUB()[g.draw] : '', kind: 'draw' };
  }
  const opp = pname(S.peers.map((on, i) => on ? i : -1).filter(i => i >= 0 && i !== me)[0]);
  if (resigned !== null) return resigned === me ? { title: T('lose'), sub: T('resignedYou'), kind: 'lose' } : { title: T('win'), sub: T('resignedOpp', pname(resigned)), kind: 'win' };
  const won = w === me;
  const SUB = {
    chess: tr('Шах и мат', 'Checkmate'),
    memo: g.scores ? `${tr('Пары', 'Pairs')} ${g.scores[me]} : ${g.scores[1 - me]}` : '',
    rps: g.wins ? `${g.wins[me]} : ${g.wins[1 - me]}` : '',
    wd: g.setter === me ? (won ? tr(`${opp} не отгадал слово «${g.word}»`, `${opp} didn’t guess “${g.word}”`) : tr(`${opp} отгадал слово`, `${opp} guessed the word`)) : (won ? tr(`Слово «${g.word}» отгадано`, `You guessed “${g.word}”`) : tr(`Было слово «${g.word}»`, `The word was “${g.word}”`)),
    pk: won ? tr('Вы угадали категорию', 'You guessed the category') : tr('Вашу категорию угадали', 'Your category was guessed'),
    bs: won ? tr('Флот соперника потоплен', 'You sank the enemy fleet') : tr('Ваш флот потоплен', 'Your fleet was sunk')
  };
  return { title: won ? T('win') : T('lose'), sub: SUB[k] || '', kind: won ? 'win' : 'lose' };
}

function renderOver() {
  const g = S.g, over = !!g && g.winner !== null && S.kind !== 'pt';
  $('over').hidden = !over;
  document.body.classList.toggle('has-over', over);
  if (!over) return;
  const r = overResult(g);
  $('res').textContent = r.title;
  $('resSub').textContent = r.sub || '';
  $('resSub').hidden = !r.sub;
  $('resIcon').className = 'over-badge ' + r.kind;
  $('resIcon').innerHTML = icon(r.kind === 'win' ? 'trophy' : r.kind === 'draw' ? 'half' : r.kind === 'lose' ? 'flag' : 'sparkle');
  const active = seats();
  $('resScore').innerHTML = active.map(i => `<span class="sc${i === S.me ? ' me' : ''}">${avatar(pname(i), i, 'sm')}<b>${S.score[i] || 0}</b></span>`).join('<i class="sep">:</i>');
  const votes = S.rematch || [];
  const btn = $('btnAgain'), other = $('btnOther'), note = $('rematchNote');
  if (S.spec) {
    btn.hidden = !freeSeat();
    btn.disabled = false;
    btn.setAttribute('data-m', '{"t":"sit"}');
    $('btnAgainTxt').textContent = T('sit');
    other.hidden = true;
    note.hidden = true;
    return;
  }
  btn.hidden = false;
  other.hidden = false;
  btn.setAttribute('data-m', '{"t":"again"}');
  const mine = votes.indexOf(S.me) >= 0, others = votes.filter(s => s !== S.me);
  btn.disabled = mine;
  $('btnAgainTxt').textContent = mine ? T('rematchWait') : others.length ? T('rematchAccept') : T('rematch');
  note.hidden = !others.length || mine;
  if (others.length) note.textContent = T('rematchWants', others.map(pname).join(', '));
}

// ---------- Чат ----------
let chat = [], unread = 0, chatOpen = false, chatSeq = 0;
function setChat(open, focus) {
  chatOpen = open;
  $('drawer').hidden = !open;
  document.body.classList.toggle('chat-open', open);
  if (open) {
    unread = 0;
    $('cPrev').hidden = true;
    renderChat();
    if (focus) $('chIn').focus();
  }
  $('badge').hidden = !unread;
  $('badge').textContent = unread > 9 ? '9+' : unread;
}
function renderChat() {
  const l = $('cList');
  // Новые с прошлой отрисовки сообщения въезжают; история и первая отрисовка — без анимации
  const seen = renderChat.seen;
  renderChat.seen = chatSeq;
  l.innerHTML = chat.length
    ? chat.map(m => `<div class="cm${S && m.from === S.me && !m.spec && S.me >= 0 ? ' me' : ''}${m.spec ? ' spec' : ''}${seen !== undefined && m.seq > seen ? ' in' : ''}"><b>${esc(m.from === 1 && S && S.isBot ? T('botName') : m.name)}${m.spec ? ` · ${T('spectator').toLowerCase()}` : ''}</b><span>${esc(m.text)}</span></div>`).join('')
    : `<p class="hint center">${T('chatEmpty')}</p>`;
  l.scrollTop = l.scrollHeight;
}
function addChat(m) {
  m.seq = ++chatSeq;
  chat.push(m);
  if (chat.length > 100) chat.shift();
  if (chatOpen) return renderChat();
  if (S && (m.from !== S.me || m.spec)) {
    unread++;
    haptic('light');
    sfx.play('notify');
    setChat(false);
    const p = $('cPrev');
    p.innerHTML = `<b>${esc(m.name)}</b><span>${esc(m.text)}</span>`;
    p.hidden = false;
    clearTimeout(addChat.t);
    addChat.t = setTimeout(() => { p.hidden = true; }, 3500);
  }
}
function sendChat() {
  const v = $('chIn').value.trim();
  if (!v) return;
  haptic('light');
  send({ t: 'chat', text: v });
  $('chIn').value = '';
}

// ---------- Меню «Ещё» и настройки ----------
function openMore() {
  const items = [];
  if (S) {
    const g = S.g;
    if (!S.spec && gameRunning() && RESIGNABLE.indexOf(S.kind) >= 0) {
      if (S.kind === 'chess' && (g.drawOffer === null || g.drawOffer === undefined)) items.push({ icon: 'half', label: T('offerDraw'), act: 'offerDraw' });
      items.push({ icon: 'flag', label: T('resign'), act: 'resign' });
    }
    if (S.kind) items.push({ icon: 'help', label: T('howToPlay'), act: 'guide' });
    if (!S.spec && S.kind) items.push({ icon: 'grid', label: T('otherGame'), act: 'toMenu' });
    if (S.spec && freeSeat()) items.push({ icon: 'user', label: T('sit'), act: 'sit' });
    if (!S.isBot) items.push({ icon: 'share', label: T('invite'), act: 'share' });
  }
  items.push({ icon: 'sliders', label: T('settings'), act: 'settings' });
  items.push({ icon: 'logout', label: T('leave'), act: 'leave', danger: true });
  $('moreTitle').textContent = S ? (S.kind ? I18N[lang].games[S.kind][0] : `${T('room')} ${S.code}`) : T('more');
  $('moreList').innerHTML = items.map(it => `<button class="list-item${it.danger ? ' danger' : ''}" data-more="${it.act}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`).join('');
  showModal('moreSheet');
}

async function resign() {
  if (!(await ask(T('resignConfirm'), { yes: T('resign'), danger: true }))) return;
  haptic('medium');
  send({ t: 'resign' });
}
function offerDraw() {
  haptic('light');
  send({ t: 'draw_offer' });
}

const MORE = {
  offerDraw,
  resign,
  toMenu: async () => {
    if (gameRunning() && !(await ask(T('abortConfirm'), { danger: true }))) return;
    send({ t: 'menu' });
  },
  sit: () => send({ t: 'sit' }),
  guide: () => openGuide(S && S.kind),
  share: () => doShare(),
  settings: () => openSettings(),
  leave: () => leaveRoom()
};

// Стеклянная «линза» под выбранным пунктом переключателя: едет к нему с пружиной (CSS: .seg::before)
function placeThumbs() {
  qsa('.seg[data-pref]').forEach(seg => {
    const on = seg.querySelector('button.on');
    if (!on || !seg.offsetWidth) return;
    seg.style.setProperty('--tx', on.offsetLeft + 'px');
    seg.style.setProperty('--tw', on.offsetWidth + 'px');
    // Первый раз — без поездки из угла: линза включается кадром позже, уже на месте
    if (!seg.classList.contains('thumbed')) requestAnimationFrame(() => seg.classList.add('thumbed'));
  });
}
function syncSettings() {
  qsa('.seg[data-pref], .themes[data-pref]').forEach(seg => {
    const v = prefs[seg.getAttribute('data-pref')];
    qsa('button', seg).forEach(b => {
      const on = b.getAttribute('data-v') === v;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });
  placeThumbs();
  qsa('input.switch[data-pref]').forEach(sw => { sw.checked = !!prefs[sw.getAttribute('data-pref')]; });
}
function openSettings() {
  showModal('settingsSheet');
  syncSettings();
}
// Смена темы: новая тема раскрывается кругом от нажатой плитки (View Transitions — Chrome 111+, Safari 18+).
// Где этого нет или включено «Уменьшить движение» — тема меняется сразу
let themeFrom = null;
function switchTheme() {
  const from = themeFrom;
  themeFrom = null;
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || calm || document.hidden || !from) return applyTheme();
  let vt;
  try { vt = document.startViewTransition(applyTheme); } catch (_) { return applyTheme(); }
  if (!vt || !vt.ready) return;
  vt.ready.then(() => {
    const x = from[0], y = from[1];
    const r = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)', pseudoElement: '::view-transition-new(root)' }
    );
  }).catch(() => {});
}
function setPref(k, v) {
  prefs[k] = v;
  savePrefs();
  if (k === 'theme') switchTheme();
  if (k === 'lang') {
    lang = langFor(v);
    applyLanguage();
    if (guideKind && !$('guideSheet').hidden) openGuide(guideKind);
    renderGamesList();
    setConn(isOpen() ? 'on' : 'off');
    updateResume();
    if (S) render();
    if (chatOpen) renderChat();
  }
  if (k === 'sound' && v) sfx.play('tap');
  if (k === 'vib' && v) haptic('medium');
  syncSettings();
}

// ---------- Действия ----------
async function pickGame(k) {
  if (!S || S.spec) return;
  const n = S.peers.filter(Boolean).length;
  if (S.isBot && BOT_GAMES.indexOf(k) < 0) { haptic('warning'); return toast(T('botOnly')); }
  if (n > 2 && MULTI_GAMES.indexOf(k) < 0) {
    haptic('warning');
    return toast(tr(`Эта игра только для двоих (в комнате ${n})`, `This game is for 2 players (${n} in the room)`));
  }
  let opts;
  if (k === 'durak') {
    const v = await choose(tr('Какой дурак?', 'Which Durak?'), [
      { value: 'classic', label: tr('Подкидной', 'Classic'), sub: tr('подкидывать карты того же достоинства', 'add cards matching ranks on the table'), primary: prefs.durak === 'classic', icon: 'g_durak' },
      { value: 'transfer', label: tr('Переводной', 'Transfer'), sub: tr('картой того же достоинства можно перевести ход', 'pass the attack on with a same-rank card'), primary: prefs.durak === 'transfer', icon: 'refresh' }
    ]);
    if (!v) return;
    prefs.durak = v;
    savePrefs();
    opts = { transfer: v === 'transfer' };
  }
  haptic('medium');
  sfx.play('tap');
  send({ t: 'pick', k, opts, lang });
}

async function onDurakCard(r, s) {
  const g = S.g, inf = durakCardInfo(g, { r, s });
  let t = inf.transfer && !inf.beat ? 'transfer' : 'card';
  if (inf.transfer && inf.beat) {
    t = await choose(tr('Перевести или отбиться?', 'Transfer or beat?'), [
      { value: 'transfer', label: tr('Перевести', 'Transfer'), primary: true, icon: 'refresh' },
      { value: 'card', label: tr('Отбиться', 'Beat'), icon: 'shield' }
    ]);
    if (!t) return;
  }
  haptic('light');
  sfx.play('tap');
  send({ t, r, s });
}

async function onChessSquare(i) {
  const g = S.g;
  if (!g || S.me < 0 || g.turn !== S.me || g.winner !== null) return;
  if (chessSelected !== null) {
    const mv = (g.legalMoves || []).filter(m => m.from === chessSelected && m.to === i)[0];
    if (mv) {
      const from = chessSelected, piece = g.b[from], row = (i / 8) | 0;
      let promo;
      if (piece && piece.t === 'p' && (row === 0 || row === 7)) {
        const NAMES = { q: tr('Ферзь', 'Queen'), r: tr('Ладья', 'Rook'), b: tr('Слон', 'Bishop'), n: tr('Конь', 'Knight') };
        promo = await choose(tr('Превратить пешку в…', 'Promote to…'), ['q', 'r', 'b', 'n'].map(t => ({ value: t, html: pieceHtml(t, S.me), label: NAMES[t] })), { layout: 'promo' });
        if (!promo) return;
      }
      haptic('light');
      sfx.play('move');
      chessSelected = null;
      send({ t: 'chess_move', from, to: i, promo });
      return;
    }
  }
  const p = g.b[i];
  if (p && p.c === S.me) {
    haptic('light');
    chessSelected = chessSelected === i ? null : i;
    render();
  } else if (chessSelected !== null) {
    chessSelected = null;
    render();
  }
}

// Морской бой, расстановка: выбрать корабль, повернуть его или передвинуть в клетку.
// Сначала проверяем на месте, чтобы не ждать ответа сервера на заведомо неверный ход
const bsMyShips = () => (S && S.g && S.g.boards && S.me >= 0 ? S.g.boards[S.me].ships : []);
function bsTry(cands) {
  const ships = bsMyShips();
  const ok = cands.filter(c => bsFits(ships, c, bsSel))[0];
  if (!ok) { haptic('warning'); sfx.play('error'); return toast(errText('Сюда корабль не встанет'), 'err'); }
  haptic('light');
  sfx.play('tap');
  send({ t: 'bs_place', s: bsSel, r: ok.r, c: ok.c, v: ok.v });
}
function bsRotate() {
  const s = bsMyShips().filter(x => x.k === bsSel)[0];
  if (!s) return;
  const v = !s.v, cands = [];
  // Поворот вокруг носа; у края или рядом с другим кораблём пробуем сдвинуть вдоль новой оси
  for (let d = 0; d < s.n; d++) cands.push(v ? { n: s.n, v, r: s.r - d, c: s.c } : { n: s.n, v, r: s.r, c: s.c - d });
  bsTry(cands);
}
function onBsShip(k) {
  if (bsSel === k) return bsRotate();
  haptic('light');
  bsSel = k;
  render();
}
function onBsCell(i) {
  if (bsSel === null) { haptic('warning'); return toast(tr('Сначала нажмите на корабль', 'Tap a ship first')); }
  const s = bsMyShips().filter(x => x.k === bsSel)[0];
  if (!s) return;
  const r = (i / 10) | 0, c = i % 10, cands = [];
  // Клетка становится носом корабля, а если он не влезает — корабль сдвигается так, чтобы её накрыть
  for (let d = 0; d < s.n; d++) cands.push(s.v ? { n: s.n, v: true, r: r - d, c } : { n: s.n, v: false, r, c: c - d });
  bsTry(cands);
}

async function doShare() {
  if (!S) return;
  haptic('light');
  if (isNativeApp && window.IOSBridge.shareRoom) {
    const res = await window.IOSBridge.shareRoom(S.code);
    if (res === 'copied') toast(T('linkCopied'));
    return;
  }
  const url = location.origin + location.pathname + '?room=' + S.code;
  if (navigator.share) {
    try { await navigator.share({ title: T('appTitle'), text: tr('Сыграем?', 'Let’s play?'), url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  if (await copyText(url)) return toast(T('linkCopied'));
  ask(T('copyLink'), { value: url, yes: T('close'), alert: true });
}

async function leaveRoom() {
  if (S && !S.spec && gameRunning() && !(await ask(T('leaveConfirmGame'), { yes: T('leave'), danger: true }))) return;
  haptic('light');
  leaving = true;
  send({ t: 'leave' });
  forgetRoom();
  resetToLobby();
}

function resetToLobby(silent) {
  S = null;
  BotPal.update(null, null);
  code = null;
  lastGid = -1;
  setUrlRoom(null);
  showScreen('lobby');
  $('board').innerHTML = '';
  $('over').hidden = true;
  document.body.classList.remove('has-over');
  $('offNote').hidden = true;
  mmSearching = false;
  MODALS.forEach(id => { $(id).hidden = true; });
  if (choose.close) choose.close(null);
  syncScrim();
  chat = [];
  unread = 0;
  setChat(false);
  $('cPrev').hidden = true;
  updateResume();
  if (!silent) toast(T('leftRoom'));
}

// ---------- Лобби ----------
function updateAvatar() {
  const n = $('guest').value.trim();
  const ch = n ? n[0].toUpperCase() : '?';
  if ($('avatar').textContent === ch) return;
  const had = $('avatar').textContent;
  $('avatar').textContent = ch;
  if (had) bump($('avatar'));
}
function updateResume() {
  const last = readJSON(LS, 'twop_last');
  const show = !S && !code && !!last && !!last.code && Date.now() - last.at < 10 * 60e3;
  $('resumeCard').hidden = !show;
  if (show) $('resumeSub').textContent = (last.kind && I18N[lang].games[last.kind] ? I18N[lang].games[last.kind][0] + ' · ' : '') + `${T('room')} ${last.code}`;
}

// Рисунок в JPEG. Сервер принимает до миллиона символов: если очень пёстрый рисунок вышел больше, пережимаем
function drawingJpeg() {
  for (const q of [0.88, 0.75, 0.6, 0.45]) {
    const url = cv.toDataURL('image/jpeg', q);
    if (url.length <= 990000) return url;
  }
  const small = document.createElement('canvas');
  small.width = small.height = 400;
  small.getContext('2d').drawImage(cv, 0, 0, 400, 400);
  return small.toDataURL('image/jpeg', 0.6);
}

const UI = {
  chat: () => setChat(!chatOpen, true),
  cclose: () => setChat(false),
  csend: sendChat,
  more: openMore,
  moreClose: () => hideModal('moreSheet'),
  settings: openSettings,
  settingsClose: () => hideModal('settingsSheet'),
  guide: () => openGuide(S && S.kind),
  guideClose: closeGuide,
  resign,
  offerDraw,
  bsRotate,
  psubmit: async () => {
    if (!(await ask(tr('Отправить рисунок? Изменить его будет нельзя.', 'Submit the drawing? You can’t change it later.'), { yes: tr('Отправить', 'Submit') }))) return;
    haptic('medium');
    myImg = drawingJpeg();
    send({ t: 'pimg', img: myImg });
    render();
  },
  pundo: () => {
    haptic('light');
    const u = undo.pop();
    if (u) cx.putImageData(u, 0, 0);
  },
  pclear: async () => {
    if (!(await ask(tr('Стереть весь рисунок?', 'Clear the whole drawing?'), { danger: true }))) return;
    haptic('medium');
    undo.push(cx.getImageData(0, 0, 600, 600));
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, 600, 600);
  }
};

document.addEventListener('click', async e => {
  const t = e.target;
  if (t.closest('#askSheet')) return;
  if (t.closest('#scrim')) {
    if (choose.close) return choose.close(null);
    if (!$('guideSheet').hidden) return closeGuide();
    if (!$('moreSheet').hidden) return hideModal('moreSheet');
    if (!$('settingsSheet').hidden) return hideModal('settingsSheet');
    return;
  }
  if (t.closest('#cPrev')) { $('cPrev').hidden = true; return setChat(true, true); }

  const more = t.closest('[data-more]');
  if (more) { hideModal('moreSheet'); return MORE[more.getAttribute('data-more')](); }

  const seg = t.closest('.seg[data-pref] button[data-v], .themes[data-pref] button[data-v]');
  if (seg) {
    haptic('light');
    const r = seg.getBoundingClientRect();
    if (seg.parentNode.getAttribute('data-pref') === 'theme') themeFrom = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
    return setPref(seg.parentNode.getAttribute('data-pref'), seg.getAttribute('data-v'));
  }

  const gd = t.closest('[data-guide]');
  if (gd) { haptic('light'); return openGuide(gd.getAttribute('data-guide')); }

  const pkBtn = t.closest('[data-pktarget]');
  if (pkBtn) { haptic('light'); pkTarget = +pkBtn.getAttribute('data-pktarget'); return render(); }

  const sq = t.closest('.sq[data-sq]');
  if (sq && S && S.kind === 'chess') return onChessSquare(+sq.getAttribute('data-sq'));

  const bsShipEl = t.closest('[data-bss]');
  if (bsShipEl && S && S.kind === 'bs') return onBsShip(+bsShipEl.getAttribute('data-bss'));
  const bsCellEl = t.closest('[data-bsc]');
  if (bsCellEl && S && S.kind === 'bs') return onBsCell(+bsCellEl.getAttribute('data-bsc'));

  const cardEl = t.closest('[data-card]');
  if (cardEl && S && S.kind === 'durak') {
    const rs = cardEl.getAttribute('data-card').split('-');
    return onDurakCard(+rs[0], +rs[1]);
  }

  const x = t.closest('[data-m],[data-k],[data-f],[data-ui],[data-col],[data-sz],[data-tool]');
  if (!x || x.disabled) return;
  const d = x.dataset;
  if (d.ui) return UI[d.ui] && UI[d.ui]();
  if (d.col) { haptic('light'); pen.col = d.col; pen.tool = 'pen'; return render(); }
  if (d.sz) { haptic('light'); pen.sz = +d.sz; pen.tool = 'pen'; return render(); }
  if (d.tool) { haptic('light'); pen.tool = 'eraser'; return render(); }
  if (d.k) return pickGame(d.k);
  if (d.f) {
    const el = $(d.in);
    if (!el.value.trim()) { haptic('warning'); return toast(T('enterText')); }
    haptic('light');
    lastSent = { id: el.id, v: el.value };
    const payload = { t: d.f, w: el.value };
    if (d.f === 'item' && pkTarget !== null) payload.target = pkTarget;
    send(payload);
    el.value = '';
    return;
  }
  if (!d.m) return;
  let o;
  try { o = JSON.parse(d.m); } catch (_) { return; }
  if (o.t === 'giveup' && !(await ask(tr('Закончить игру и раскрыть категории?', 'End the game and reveal categories?')))) return;
  // «Другая игра» посреди партии раньше молча обрывала игру у всех
  if (o.t === 'menu' && gameRunning() && !(await ask(T('abortConfirm'), { danger: true }))) return;
  haptic('light');
  sfx.play('tap');
  send(o);
});

// «Авто»: язык браузера сменили, пока страница открыта
window.addEventListener('languagechange', () => { if (prefs.lang === 'auto' && langFor('auto') !== lang) setPref('lang', 'auto'); });

document.addEventListener('change', e => {
  const sw = e.target.closest && e.target.closest('input.switch[data-pref]');
  if (sw) setPref(sw.getAttribute('data-pref'), sw.checked);
});

// ПК: колесо мыши прокручивает руку в «Дураке» по горизонтали
$('board').addEventListener('wheel', e => {
  const hand = e.target.closest('.hand');
  if (hand && e.deltaY && !e.deltaX && hand.scrollWidth > hand.clientWidth) {
    hand.scrollLeft += e.deltaY * 0.9;
    e.preventDefault();
  }
}, { passive: false });

// Enter во время набора через IME (китайская/японская раскладка, часть Android-клавиатур) не отправляет текст
const isEnter = e => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;
$('chIn').addEventListener('keydown', e => { if (isEnter(e)) sendChat(); });
$('codeIn').addEventListener('keydown', e => { if (isEnter(e)) $('join').click(); });
$('codeIn').addEventListener('input', () => { $('codeIn').value = $('codeIn').value.toUpperCase().replace(/[^A-ZА-Я]/g, ''); });
$('guest').addEventListener('keydown', e => { if (isEnter(e)) $('guest').blur(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (choose.close) return choose.close(null);
    if (!$('guideSheet').hidden) return closeGuide();
    if (!$('moreSheet').hidden) return hideModal('moreSheet');
    if (!$('settingsSheet').hidden) return hideModal('settingsSheet');
    if (chatOpen) return setChat(false);
    if (!$('mmSheet').hidden) $('cancelMm').click();
    return;
  }
  if (isEnter(e) && choose.close && !$('askSheet').hidden && !(e.target.closest && e.target.closest('#askBtns'))) {
    e.preventDefault();
    return choose.close(choose.enter);
  }
  if (isEnter(e) && e.target.matches && e.target.matches('.frm input')) e.target.parentNode.querySelector('[data-f]').click();
});

$('guest').value = LS.get('dname') || '';
$('guest').addEventListener('input', () => { LS.set('dname', $('guest').value); updateAvatar(); });

$('quickPlay').onclick = () => {
  haptic('medium');
  leaving = false;
  forgetRoom();
  send({ t: 'mm_join', token: tok, name: myName(), lang });
};
$('cancelMm').onclick = () => {
  haptic('light');
  mmSearching = false;
  hideModal('mmSheet');
  send({ t: 'mm_leave', token: tok });
};
$('soloPlay').onclick = () => {
  haptic('medium');
  leaving = false;
  send({ t: 'bot_room', token: tok, name: myName(), lang });
};
$('create').onclick = () => {
  haptic('medium');
  code = null;
  joinRoom();
};
$('join').onclick = () => {
  const v = $('codeIn').value.trim().toUpperCase();
  if (v.length !== 4) { haptic('warning'); return toast(T('enterCode4')); }
  haptic('medium');
  code = v;
  joinRoom();
};
$('resumeBtn').onclick = () => {
  const last = readJSON(LS, 'twop_last');
  if (!last) return;
  haptic('medium');
  code = last.code;
  joinRoom();
};
$('resumeClose').onclick = () => { forgetRoom(); updateResume(); };
$('share').onclick = doShare;
$('copyCode').onclick = async () => { if (S && await copyText(S.code)) { haptic('light'); toast(T('codeCopied')); } };
$('startRoomBtn').onclick = () => { haptic('medium'); send({ t: 'open_menu' }); };
$('leaveBtn').onclick = leaveRoom;

// Список игр на главном экране: значок, название, пара слов об игре. Нажатие открывает правила
function renderGamesList() {
  const about = T('gamesAbout');
  $('chipStack').innerHTML = ['durak', 'chess', 'bs', 'c4', 'wd'].map(k => `<i class="gchip" style="--tint:${GAME_TINT[k]}">${icon('g_' + k)}</i>`).join('');
  $('glist').innerHTML = GAME_ORDER.map(k => `<li><button class="grow-row" data-guide="${k}"><span class="gchip" style="--tint:${GAME_TINT[k]}" aria-hidden="true">${icon('g_' + k)}</span>` +
    `<span class="gtxt"><b>${esc(I18N[lang].games[k][0])}</b><small>${esc(about[k])}</small></span>${icon('help', 'ghelp')}</button></li>`).join('');
}

// Жидкое стекло «загорается» там, где его коснулись: ставим координаты касания или курсора
// в --mx/--my, CSS рисует от этой точки мягкий блик (.lit — пока палец на кнопке)
function initGlassLight() {
  if (!window.PointerEvent) return;
  const SEL = '.tile, .cell, .rps-btn, .btn, .icon-btn.glass, .icon-btn.primary, .memo-card.closed';
  const place = (el, e) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px');
    el.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
  };
  const find = e => (e.target && e.target.closest ? e.target.closest(SEL) : null);
  let lit = null;
  document.addEventListener('pointerdown', e => {
    if (lit) lit.classList.remove('lit');
    lit = find(e);
    if (!lit) return;
    place(lit, e);
    lit.classList.add('lit');
  }, { passive: true });
  const release = () => {
    const el = lit;
    lit = null;
    if (el) setTimeout(() => el.classList.remove('lit'), 140);
  };
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });
  if (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let ev = null, raf = 0;
    document.addEventListener('pointermove', e => {
      ev = e;
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; const el = find(ev); if (el) place(el, ev); });
    }, { passive: true });
  }
}

// ---------- Запуск ----------
qsa('[data-icon]').forEach(el => { el.innerHTML = icon(el.getAttribute('data-icon')); });
$('appVersion').textContent = 'v' + APP_VERSION;
// Политика открывается в новой вкладке, чтобы не рвать партию; в приложении — в том же окне
qsa('a.ext-link').forEach(a => { if (!isNativeApp) { a.target = '_blank'; a.rel = 'noopener'; } });
renderGamesList();
initGlassLight();
window.addEventListener('resize', () => { if (!$('settingsSheet').hidden) placeThumbs(); });
// Лобби прокручено: под вырезом экрана появляется матовая полоса (см. #lobby::before)
$('lobby').addEventListener('scroll', function () { this.classList.toggle('scrolled', this.scrollTop > 4); }, { passive: true });
if (!canVibrate) $('vibSetting').hidden = true;
applyTheme();
applyLanguage();
syncSettings();
updateAvatar();
updateResume();
setConn('wait');
connect();
setTimeout(() => { loadAdsScript(); initAds(); }, 1500);
