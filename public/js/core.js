'use strict';
// Общая инфраструктура: хранилище, настройки, язык, тема, вибрация, звуки, диалоги, соединение.
// Скрипты подключаются обычными <script defer>: объявления верхнего уровня общие для всех файлов.

const APP_VERSION = '3.3';
const $ = id => document.getElementById(id);
const qsa = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// ---------- Хранилище ----------
// При запрещённых cookie (и в некоторых встроенных браузерах) обращение к localStorage бросает исключение
const mkStore = get => ({
  get(k) { try { return get().getItem(k); } catch (_) { return null; } },
  set(k, v) { try { get().setItem(k, v); } catch (_) {} },
  del(k) { try { get().removeItem(k); } catch (_) {} }
});
const LS = mkStore(() => window.localStorage);
const SS = mkStore(() => window.sessionStorage);
const readJSON = (store, k) => { try { return JSON.parse(store.get(k) || 'null'); } catch (_) { return null; } };

// ---------- Темы ----------
// tone — светлая или тёмная основа (общие цвета, строка состояния), bar — цвет строки браузера под верх фона.
// Тот же список — в скрипте в начале index.html (он ставит тему до отрисовки)
const THEMES = {
  light: { tone: 'light', bar: '#eceff8' },
  dark: { tone: 'dark', bar: '#0a0b12' },
  sakura: { tone: 'light', bar: '#7dbff3' },
  lavender: { tone: 'dark', bar: '#3a2e47' },
  sketch: { tone: 'light', bar: '#f7f6f2' },
  aqua: { tone: 'dark', bar: '#0a4a66' }
};
const isTheme = t => Object.prototype.hasOwnProperty.call(THEMES, t);

// ---------- Настройки ----------
const prefs = (() => {
  const p = readJSON(LS, 'twop_prefs') || {};
  const oldTheme = LS.get('twop_theme');
  return {
    theme: p.theme === 'auto' || isTheme(p.theme) ? p.theme : (oldTheme === 'light' || oldTheme === 'dark' ? oldTheme : 'auto'),
    // 'auto' — язык определяется по браузеру и часовому поясу (js/lang.js), 'ru' / 'en' — выбран вручную
    lang: window.TwopLang ? window.TwopLang.pref() : (p.lang === 'en' || p.lang === 'ru' ? p.lang : 'auto'),
    sound: p.sound !== false,
    vib: p.vib !== false,
    durak: p.durak === 'transfer' ? 'transfer' : 'classic'
  };
})();
// v: 2 — язык хранится как 'auto' | 'ru' | 'en' (раньше сохранялся всегда, даже не выбранный)
const savePrefs = () => LS.set('twop_prefs', JSON.stringify(Object.assign({ v: 2 }, prefs)));

// ---------- Язык ----------
const detectLang = () => (window.TwopLang ? window.TwopLang.detect() : (/^ru/i.test(navigator.language || '') ? 'ru' : 'en'));
const langFor = p => (p === 'auto' ? detectLang() : p);
let lang = langFor(prefs.lang);
const tr = (ru, en) => (lang === 'en' ? en : ru);

const I18N = {
  ru: {
    appTitle: 'Игры для двоих', appShort: 'Игры для двоих',
    lobbyTitle: 'Сыграем?',
    lobbyDesc: 'Карты, шахматы, морской бой, слова и рисование. С другом, со случайным соперником или с ботом.',
    heroBadge: '10 игр · без регистрации',
    namePh: 'Ваше имя', quickPlay: 'Быстрая игра', quickPlaySub: 'случайный соперник онлайн',
    soloPlay: 'Игра с ботом', soloPlaySub: 'шахматы, дурак и ещё 6 игр',
    friendsTitle: 'С друзьями', createRoom: 'Создать комнату', codePh: 'КОД', joinBtn: 'Войти',
    resumeTitle: 'Незаконченная игра', resumeBtn: 'Вернуться',
    waitText: 'Позовите друга — отправьте ему код или ссылку', shareBtn: 'Пригласить', copyCode: 'Код',
    startGame: 'Начать', hostWaitHint: 'Хост скоро выберет игру…',
    menuTitle: 'Во что играем?', chatHead: 'Чат', chatPh: 'Сообщение…', chatEmpty: 'Здесь пока тихо. Напишите что-нибудь',
    otherGame: 'Другая игра', rematch: 'Реванш', rematchAccept: 'Принять реванш', rematchWait: 'Ждём соперника…',
    rematchWants: n => `${n} хочет реванш`,
    mmTitle: 'Ищем соперника', mmDesc: 'Обычно это занимает несколько секунд', cancel: 'Отмена',
    you: 'Вы', opponent: 'Соперник', win: 'Победа', lose: 'Поражение', draw: 'Ничья', gameOver: 'Игра окончена',
    yourTurn: 'Ваш ход', oppTurn: 'Ход соперника',
    connecting: 'Подключение…', offlineShort: 'Нет связи', online: n => `${n} в сети`,
    linkCopied: 'Ссылка скопирована', codeCopied: 'Код скопирован', matchFound: 'Соперник найден!',
    enterCode4: 'Введите код из 4 букв', enterText: 'Введите текст',
    botOnly: 'С ботом эта игра недоступна', noServerConn: 'Нет связи с сервером, подключаемся…',
    games: {
      chess: ['Шахматы', 'классика 8×8'], durak: ['Дурак', 'подкидной и переводной'], ttt: ['Крестики-нолики', 'три в ряд'],
      c4: ['4 в ряд', 'собери линию'], rps: ['Камень, ножницы, бумага', 'до трёх побед'], memo: ['Мемори', 'найди пары'],
      wd: ['Wordies', 'слово за 6 попыток'], bs: ['Морской бой', 'потопи флот соперника'], pk: ['Я иду в поход', 'угадай категорию'],
      pt: ['Портреты', 'рисуем друг друга']
    },
    tagBot: 'бот', tagMulti: '2–4', tagDuo: 'вдвоём', tagFriends: 'с друзьями',
    leave: 'Выйти', leaveConfirm: 'Выйти из комнаты?', leaveConfirmGame: 'Партия ещё идёт. Выйти из комнаты?', leftRoom: 'Вы вышли из комнаты',
    yes: 'Да', close: 'Закрыть', settings: 'Настройки', theme: 'Тема', themeAuto: 'Авто', langAuto: 'Авто', themeLight: 'Светлая', themeDark: 'Тёмная', themeSakura: 'Сакура', themeLavender: 'Лаванда', themeSketch: 'Эскиз', themeAqua: 'Аквариум',
    language: 'Язык', sound: 'Звуки', vibration: 'Вибрация', more: 'Ещё', chat: 'Чат', send: 'Отправить',
    playerLeft: n => `${n || 'Игрок'} вышел из комнаты`, roomGone: 'Комната больше не существует',
    replaced: 'Игра открыта в другой вкладке или на другом устройстве',
    offline: n => `${n}: нет связи, ждём переподключения`,
    abortConfirm: 'Прервать партию для всех игроков?', copyLink: 'Скопируйте ссылку и отправьте другу',
    botName: 'Бот', botPoke: 'Бот. Можно стукнуть', spectator: 'Зритель', spectating: 'Вы смотрите партию', sit: 'Занять место',
    specWaiting: 'Игроки выбирают игру', resign: 'Сдаться', resignConfirm: 'Сдаться? Победа достанется сопернику.',
    offerDraw: 'Предложить ничью', drawOffered: 'Вы предложили ничью', drawOfferFrom: n => `${n} предлагает ничью`,
    accept: 'Принять', decline: 'Отклонить', invite: 'Пригласить друга', room: 'Комната', players: n => `${n} ${n === 1 ? 'игрок' : n < 5 ? 'игрока' : 'игроков'}`,
    host: 'Хост', waitingPlayer: 'Ждём игрока…', optionalSeat: 'Свободное место', resignedYou: 'Вы сдались', resignedOpp: n => `${n} сдался`,
    yourScore: 'Счёт',
    gamesTitle: 'Игры', privacy: 'Политика конфиденциальности', adLabel: 'Реклама',
    gamesHint: 'нажмите для правил', howToPlay: 'Как играть', rulesAll: 'Правила игр',
    gamesAbout: {
      durak: 'Подкидной или переводной, на 2–4 игроков. Бот играет в обе версии.',
      chess: 'Полные правила: рокировка, взятие на проходе, превращение пешки, предложение ничьей.',
      ttt: 'Классика на поле 3×3 — партия за минуту.',
      c4: 'Бросайте фишки и соберите четыре в ряд раньше соперника.',
      memo: 'Открывайте по две карточки и находите пары. Кто запомнит больше?',
      wd: 'Один загадывает слово, другой отгадывает его за шесть попыток.',
      bs: 'Расставьте флот на поле 10×10 и потопите корабли соперника первым.',
      rps: 'Камень, ножницы, бумага — до трёх побед.',
      pk: 'Угадайте тайное правило: что можно взять с собой в поход. На 2–4 игроков.',
      pt: 'Нарисуйте портреты друг друга или картинку на общую тему.'
    }
  },
  en: {
    appTitle: 'Two Player Games', appShort: 'Two Player Games',
    lobbyTitle: 'Let’s play?',
    lobbyDesc: 'Cards, chess, sea battle, words and drawing. With a friend, a random opponent or a bot.',
    heroBadge: '10 games · no sign-up',
    namePh: 'Your name', quickPlay: 'Quick match', quickPlaySub: 'random opponent online',
    soloPlay: 'Play a bot', soloPlaySub: 'chess, durak and 6 more games',
    friendsTitle: 'With friends', createRoom: 'Create room', codePh: 'CODE', joinBtn: 'Join',
    resumeTitle: 'Unfinished game', resumeBtn: 'Return',
    waitText: 'Invite a friend — send them the code or link', shareBtn: 'Invite', copyCode: 'Code',
    startGame: 'Start', hostWaitHint: 'The host will pick a game soon…',
    menuTitle: 'What are we playing?', chatHead: 'Chat', chatPh: 'Message…', chatEmpty: 'Quiet here. Say hi',
    otherGame: 'Other game', rematch: 'Rematch', rematchAccept: 'Accept rematch', rematchWait: 'Waiting for opponent…',
    rematchWants: n => `${n} wants a rematch`,
    mmTitle: 'Finding an opponent', mmDesc: 'Usually takes a few seconds', cancel: 'Cancel',
    you: 'You', opponent: 'Opponent', win: 'Victory', lose: 'Defeat', draw: 'Draw', gameOver: 'Game over',
    yourTurn: 'Your turn', oppTurn: 'Opponent’s turn',
    connecting: 'Connecting…', offlineShort: 'Offline', online: n => `${n} online`,
    linkCopied: 'Link copied', codeCopied: 'Code copied', matchFound: 'Opponent found!',
    enterCode4: 'Enter a 4-letter room code', enterText: 'Please enter text',
    botOnly: 'Not available against the bot', noServerConn: 'No connection, reconnecting…',
    games: {
      chess: ['Chess', 'classic 8×8'], durak: ['Durak', 'classic & transfer'], ttt: ['Tic-Tac-Toe', 'three in a row'],
      c4: ['Connect 4', 'make a line'], rps: ['Rock Paper Scissors', 'first to three'], memo: ['Memory', 'find the pairs'],
      wd: ['Wordies', 'a word in 6 tries'], bs: ['Sea Battle', 'sink the enemy fleet'], pk: ['Camping Trip', 'guess the category'],
      pt: ['Portraits', 'draw each other']
    },
    tagBot: 'bot', tagMulti: '2–4', tagDuo: '2 players', tagFriends: 'with friends',
    leave: 'Leave', leaveConfirm: 'Leave the room?', leaveConfirmGame: 'The game is still on. Leave the room?', leftRoom: 'You left the room',
    yes: 'Yes', close: 'Close', settings: 'Settings', theme: 'Theme', themeAuto: 'Auto', langAuto: 'Auto', themeLight: 'Light', themeDark: 'Dark', themeSakura: 'Sakura', themeLavender: 'Lavender', themeSketch: 'Sketch', themeAqua: 'Aquarium',
    language: 'Language', sound: 'Sounds', vibration: 'Haptics', more: 'More', chat: 'Chat', send: 'Send',
    playerLeft: n => `${n || 'A player'} left the room`, roomGone: 'This room no longer exists',
    replaced: 'The game was opened in another tab or device',
    offline: n => `${n}: connection lost, waiting…`,
    abortConfirm: 'Abort the game for everyone?', copyLink: 'Copy the link and send it to a friend',
    botName: 'Bot', botPoke: 'Bot. Tap to bonk', spectator: 'Spectator', spectating: 'You are watching', sit: 'Take a seat',
    specWaiting: 'Players are choosing a game', resign: 'Resign', resignConfirm: 'Resign? Your opponent wins.',
    offerDraw: 'Offer a draw', drawOffered: 'You offered a draw', drawOfferFrom: n => `${n} offers a draw`,
    accept: 'Accept', decline: 'Decline', invite: 'Invite a friend', room: 'Room', players: n => `${n} player${n === 1 ? '' : 's'}`,
    host: 'Host', waitingPlayer: 'Waiting for a player…', optionalSeat: 'Free seat', resignedYou: 'You resigned', resignedOpp: n => `${n} resigned`,
    yourScore: 'Score',
    gamesTitle: 'Games', privacy: 'Privacy policy', adLabel: 'Advertisements',
    gamesHint: 'tap for rules', howToPlay: 'How to play', rulesAll: 'Game rules',
    gamesAbout: {
      durak: 'Classic or transfer Durak for 2–4 players. The bot plays both.',
      chess: 'Full rules: castling, en passant, promotion and draw offers.',
      ttt: 'The classic 3×3 game — a match takes a minute.',
      c4: 'Drop discs and line up four before your opponent does.',
      memo: 'Flip two cards at a time and find the pairs. Who remembers more?',
      wd: 'One player picks a word, the other has six tries to guess it.',
      bs: 'Place your fleet on a 10×10 grid and sink the enemy ships first.',
      rps: 'Rock, paper, scissors — first to three wins.',
      pk: 'Guess the secret rule for what you can take camping. 2–4 players.',
      pt: 'Draw each other’s portraits or a picture on a shared topic.'
    }
  }
};
const T = (k, ...a) => { const v = I18N[lang][k]; return typeof v === 'function' ? v(...a) : v; };

// Тексты ошибок сервера (сервер присылает их по-русски)
const ERR_EN = {
  'Комната не найдена': 'Room not found', 'Недопустимый ход': 'Illegal move', 'Первым ходит атакующий': 'The attacker moves first',
  'У защитника недостаточно карт': 'The defender doesn’t have enough cards', 'Этот режим доступен только для 2 игроков': 'This game is for 2 players only',
  'Нужно как минимум 2 игрока': 'At least 2 players needed', 'Карты нет в руке': 'Card not in hand', 'Нельзя подкинуть эту карту': 'Can’t add this card',
  'Карта не бьет': 'This card doesn’t beat it', 'Сначала отбейте все карты': 'Beat all cards first', 'Этот режим доступен только для двоих игроков': 'Not available against the bot',
  'Максимум 6 карт на столе': 'At most 6 cards on the table', 'До первого отбоя — не больше 5 карт': 'At most 5 cards before the first discard',
  'У соперника недостаточно карт': 'Not enough cards for the next player', 'Перевести нельзя': 'Can’t transfer now', 'Рисунок не принят': 'Drawing rejected',
  'Комната закрыта из-за бездействия': 'Room closed due to inactivity', 'Комната закрыта': 'The room was closed', 'Сервер перегружен': 'Server is busy, try later',
  'Сервер временно перегружен': 'Server is busy, try later', 'Неизвестная игра': 'Unknown game', 'Неверная карта': 'Invalid card', 'Ошибка игрока': 'Player error',
  'Вы уже берете карты': 'You are already taking the cards', 'Нечего отбивать': 'Nothing to beat',
  'Слово: 3–15 символов, только буквы и пробелы': 'Word: 3–15 characters, letters and spaces only', 'Только буквы и пробелы': 'Letters and spaces only',
  'Введите категорию': 'Enter a category', 'Введите предмет': 'Enter an item', 'Введите догадку': 'Enter your guess',
  'В комнате нет мест': 'The room is full', 'Сейчас нельзя занять место': 'You can’t take a seat right now',
  'Сюда корабль не встанет': 'The ship doesn’t fit here', 'Слишком часто, подождите немного': 'Too fast, please wait a moment'
};
function errText(m) {
  if (lang !== 'en') return m === 'Вы уже берете карты' ? 'Вы уже берёте карты' : m;
  if (ERR_EN[m]) return ERR_EN[m];
  const n = /^Нужно букв: (\d+)$/.exec(m || '');
  return n ? `Letters needed: ${n[1]}` : m;
}

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.setAttribute('data-lang', lang);
  document.documentElement.classList.add('i18n');
  // Название на домашнем экране и манифест установки — на языке интерфейса
  const appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appTitle) appTitle.content = T('appShort');
  const mf = document.querySelector('link[rel="manifest"]');
  if (mf) {
    if (!mf.dataset.ru) mf.dataset.ru = mf.getAttribute('href'); // с ?v= от сервера
    mf.setAttribute('href', lang === 'en' ? 'manifest.en.webmanifest' : mf.dataset.ru);
  }
  document.title = T('appTitle');
  qsa('[data-i18n]').forEach(el => { const v = T(el.getAttribute('data-i18n')); if (typeof v === 'string') el.textContent = v; });
  qsa('[data-i18n-ph]').forEach(el => { el.placeholder = T(el.getAttribute('data-i18n-ph')); });
  qsa('[data-i18n-aria]').forEach(el => { const v = T(el.getAttribute('data-i18n-aria')); el.setAttribute('aria-label', v); el.title = v; });
}

// ---------- Тема ----------
const mqLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
const effectiveTheme = () => (prefs.theme === 'auto' ? (mqLight && mqLight.matches ? 'light' : 'dark') : prefs.theme);
function applyTheme() {
  const t = effectiveTheme();
  const th = THEMES[t] || THEMES.dark;
  const root = document.documentElement;
  root.setAttribute('data-theme', t);
  root.setAttribute('data-tone', th.tone);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = th.bar;
  try {
    const sb = window.IOSBridge && window.IOSBridge.statusBar;
    if (sb && sb.setStyle) sb.setStyle({ style: th.tone === 'light' ? 'LIGHT' : 'DARK' });
  } catch (_) {}
}
if (mqLight) {
  const onScheme = () => { if (prefs.theme === 'auto') applyTheme(); };
  if (mqLight.addEventListener) mqLight.addEventListener('change', onScheme);
  else if (mqLight.addListener) mqLight.addListener(onScheme);
}

// ---------- Вибрация ----------
const bridgeHaptics = window.IOSBridge && window.IOSBridge.haptics;
const HAPTIC_MAP = { light: 'impactLight', medium: 'impactMedium', heavy: 'impactHeavy', success: 'notificationSuccess', warning: 'notificationWarning', error: 'notificationError' };
const VIBRATE = { light: 8, medium: 14, heavy: 22, success: [12, 50, 12], warning: [20, 60, 20], error: [30, 50, 30] };
const canVibrate = !!(bridgeHaptics || navigator.vibrate);
function haptic(kind) {
  if (!prefs.vib) return;
  try {
    if (bridgeHaptics) { const fn = bridgeHaptics[HAPTIC_MAP[kind]]; if (fn) fn.call(bridgeHaptics); return; }
    // Chrome запрещает вибрацию до первого касания страницы и пишет об этом в консоль
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(VIBRATE[kind] || 8);
  } catch (_) {}
}

// ---------- Звуки (синтез через WebAudio, без файлов) ----------
const sfx = (() => {
  let ctx = null;
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (_) { return null; }
    }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
    return ctx;
  };
  // iOS разрешает звук только после касания
  const unlock = () => {
    if (prefs.sound) ensure();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  const tone = (c, f, at, dur, type, vol, f2) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, at);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start(at);
    o.stop(at + dur + 0.03);
  };
  const SOUNDS = {
    tap: (c, t) => tone(c, 740, t, 0.05, 'sine', 0.035),
    move: (c, t) => tone(c, 520, t, 0.09, 'triangle', 0.07, 360),
    card: (c, t) => { tone(c, 1400, t, 0.04, 'triangle', 0.03, 700); tone(c, 300, t, 0.07, 'sine', 0.05, 180); },
    turn: (c, t) => { tone(c, 587, t, 0.09, 'sine', 0.05); tone(c, 880, t + 0.08, 0.14, 'sine', 0.05); },
    win: (c, t) => [523, 659, 784, 1047].forEach((f, i) => tone(c, f, t + i * 0.09, 0.22, 'triangle', 0.07)),
    lose: (c, t) => [392, 330, 262].forEach((f, i) => tone(c, f, t + i * 0.12, 0.25, 'sine', 0.06)),
    draw: (c, t) => { tone(c, 523, t, 0.2, 'sine', 0.05); tone(c, 523, t + 0.16, 0.2, 'sine', 0.05); },
    notify: (c, t) => { tone(c, 988, t, 0.08, 'sine', 0.04); tone(c, 1319, t + 0.07, 0.12, 'sine', 0.035); },
    error: (c, t) => tone(c, 196, t, 0.16, 'square', 0.025, 150),
    splash: (c, t) => { tone(c, 900, t, 0.16, 'sine', 0.03, 260); tone(c, 1500, t + 0.03, 0.08, 'triangle', 0.012, 600); },
    boom: (c, t) => { tone(c, 150, t, 0.32, 'sine', 0.11, 45); tone(c, 420, t, 0.08, 'square', 0.02, 90); },
    // Бот-компаньон: писк при «печати» реплики, удар, рычание
    blip: (c, t) => tone(c, 620 + Math.random() * 160, t, 0.035, 'square', 0.012),
    bonk: (c, t) => { tone(c, 320, t, 0.12, 'square', 0.035, 90); tone(c, 1400, t, 0.03, 'square', 0.012, 700); },
    grr: (c, t) => { tone(c, 110, t, 0.34, 'sawtooth', 0.03, 70); tone(c, 165, t + 0.05, 0.26, 'square', 0.012, 90); }
  };
  return {
    play(name) {
      if (!prefs.sound || !SOUNDS[name]) return;
      const c = ensure();
      if (!c || c.state !== 'running') return;
      try { SOUNDS[name](c, c.currentTime + 0.005); } catch (_) {}
    }
  };
})();

// ---------- Уведомления ----------
function toast(text, kind) {
  const e = $('toast');
  e.textContent = text;
  e.className = 'toast glass-strong on' + (kind ? ' ' + kind : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { e.className = 'toast glass-strong'; }, 2600);
}

// ---------- Модальные листы ----------
const MODALS = ['askSheet', 'settingsSheet', 'moreSheet', 'mmSheet', 'guideSheet'];
const syncScrim = () => { $('scrim').hidden = !MODALS.some(id => !$(id).hidden); };
function showModal(id) { $(id).hidden = false; syncScrim(); }
function hideModal(id) { $(id).hidden = true; syncScrim(); }

// Свой диалог вместо window.confirm/prompt: встроенные браузеры (Telegram, Instagram, VK)
// часто блокируют системные окна, и confirm() сразу возвращает false
function choose(title, options, opts) {
  opts = opts || {};
  if (choose.close) choose.close(null);
  return new Promise(resolve => {
    $('askTxt').textContent = title;
    $('askSub').textContent = opts.sub || '';
    $('askSub').hidden = !opts.sub;
    const inp = $('askInput');
    inp.hidden = opts.value === undefined;
    if (!inp.hidden) inp.value = opts.value;
    const box = $('askBtns');
    box.className = 'ask-btns ' + (opts.layout || (options.length > 2 || options.some(o => o.sub) ? 'col' : 'row'));
    box.innerHTML = options.map((o, i) =>
      `<button class="btn ${o.primary ? 'primary' : o.danger ? 'danger' : 'glass'}${o.big ? ' xl' : ''}" data-i="${i}"${o.id ? ` id="${o.id}"` : ''}>` +
      (o.icon ? icon(o.icon) : '') + (o.html || '') +
      (o.sub ? `<span class="btn-txt"><b>${esc(o.label)}</b><small>${esc(o.sub)}</small></span>` : (o.label ? `<span>${esc(o.label)}</span>` : '')) + '</button>'
    ).join('');
    const done = v => {
      hideModal('askSheet');
      box.onclick = null;
      choose.close = null;
      resolve(v);
    };
    box.onclick = e => {
      const b = e.target.closest('button[data-i]');
      if (b) { haptic('light'); done(options[+b.dataset.i].value); }
    };
    choose.close = done;
    const def = options.filter(o => o.primary)[0] || options[0];
    choose.enter = def ? def.value : null;
    showModal('askSheet');
    if (!inp.hidden) { inp.focus(); inp.select(); }
  });
}
function ask(text, o) {
  o = o || {};
  const opts = [{ label: o.yes || T('yes'), value: true, primary: !o.danger, danger: !!o.danger, id: 'askYes' }];
  if (!o.alert) opts.push({ label: o.no || T('cancel'), value: false, id: 'askNo' });
  return choose(text, opts, { value: o.value, sub: o.sub, layout: 'row' }).then(v => !!v);
}

// ---------- Буфер обмена ----------
// navigator.clipboard есть только на https/localhost; на http и в старых браузерах — запасной путь
async function copyText(t) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, t.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

// ---------- Соединение ----------
// Токен вкладки: в sessionStorage (переживает перезагрузку), а при новой вкладке/перезапуске
// приложения берём сохранённый в localStorage — так можно вернуться на своё место после закрытия
let tok = SS.get('t') || LS.get('twop_token');
// Токен — ключ к месту в комнате: делаем его непредсказуемым (криптографический генератор, если он есть)
function newToken() {
  try {
    const b = new Uint8Array(12);
    crypto.getRandomValues(b);
    return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_');
  } catch (_) {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}
if (!tok) tok = newToken();
SS.set('t', tok);
if (!LS.get('twop_token')) LS.set('twop_token', tok);

let ws = null, reconnectTimer = null, retry = 0, onlineCount = 0;
let replaced = false;  // сессию перехватила другая вкладка — не переподключаемся сами
let hiddenAt = 0, lastPong = 0;
const outbox = [];     // сообщения, отправленные во время подключения

const isOpen = () => !!ws && ws.readyState === 1;

function resolveWsUrl() {
  try {
    if (window.IOSBridge && window.IOSBridge.server) {
      const u = window.IOSBridge.server.getWsUrl();
      if (u) return u;
    }
  } catch (_) {}
  if (location.protocol === 'file:' || location.protocol === 'capacitor:' || location.protocol === 'ionic:') return 'ws://localhost:3000';
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
}

function send(o) {
  if (isOpen()) { ws.send(JSON.stringify(o)); return; }
  // Нет соединения — отправим, как только подключимся
  outbox.push({ o, at: Date.now() });
  if (outbox.length > 20) outbox.shift();
  replaced = false;
  if (!ws || ws.readyState >= 2) {
    haptic('warning');
    toast(T('noServerConn'));
    connect();
  }
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  // Нарастающая пауза со случайной добавкой: после перезапуска сервера клиенты не ломятся все разом
  const delay = Math.min(10000, 800 * Math.pow(1.6, retry++)) + Math.random() * 600;
  reconnectTimer = setTimeout(connect, delay);
}

function connect() {
  clearTimeout(reconnectTimer);
  clearTimeout(probeConnection.t);
  setConn('wait');
  if (ws) {
    ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
    try { ws.close(); } catch (_) {}
  }
  let sock;
  try { sock = new WebSocket(resolveWsUrl()); } catch (_) {
    ws = null;
    setConn('off');
    return scheduleReconnect();
  }
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    lastPong = Date.now();
    setConn('on');
    const now = Date.now();
    // Старые ходы не досылаем: за 8 секунд ситуация на столе могла измениться
    const queued = outbox.splice(0).filter(x => now - x.at < 8000).map(x => x.o);
    onSocketOpen(queued.some(o => o.t === 'join' || o.t === 'bot_room' || o.t === 'mm_join'));
    queued.forEach(o => sock.send(JSON.stringify(o)));
  };
  sock.onerror = () => setConn('off');
  sock.onclose = () => {
    if (ws !== sock) return;
    setConn('off');
    if (!replaced) scheduleReconnect();
  };
  sock.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch (_) { return; }
    if (m.t === 'pong') { lastPong = Date.now(); return; }
    if (m.t === 'online') { onlineCount = m.count || 1; if (isOpen()) setConn('on'); return; }
    if (m.t === 'ident') {
      // Сервер мог выдать вкладке свой токен (это копия другой вкладки) — храним только в этой вкладке
      if (m.token && m.token !== tok) { tok = m.token; SS.set('t', tok); }
      return;
    }
    onServerMessage(m);
  };
}

// Проверка, что соединение живое: после сна телефона или смены сети сокет часто «мёртв»,
// хотя выглядит открытым, и ходы молча пропадают
function probeConnection() {
  if (replaced) return;
  if (!ws || ws.readyState >= 2) return connect();
  if (ws.readyState !== 1) return;
  const sentAt = Date.now();
  try { ws.send('{"t":"ping"}'); } catch (_) { return connect(); }
  clearTimeout(probeConnection.t);
  probeConnection.t = setTimeout(() => { if (lastPong < sentAt) connect(); }, 4000);
}

function resumeConnection() {
  if (replaced) return;
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (away > 30000) return connect(); // после долгого сна сокет почти наверняка мёртв
  probeConnection();
}

window.addEventListener('app:pause', () => { hiddenAt = Date.now(); });
window.addEventListener('app:resume', resumeConnection);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else resumeConnection();
});
window.addEventListener('pageshow', e => { if (e.persisted) connect(); });
window.addEventListener('online', probeConnection);
setInterval(() => { if (document.visibilityState !== 'hidden') probeConnection(); }, 25000);

function setConn(st) {
  const dot = $('connDot'), txt = $('connTxt'), pill = $('connPill');
  if (!dot) return;
  dot.className = 'dot ' + (st === 'on' ? 'on' : st === 'wait' ? 'wait' : 'off');
  pill.className = 'pill status-pill ' + st;
  txt.textContent = st === 'on' ? (onlineCount ? T('online', onlineCount) : '…') : st === 'wait' ? T('connecting') : T('offlineShort');
}
