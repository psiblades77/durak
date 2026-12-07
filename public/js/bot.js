'use strict';
// Бот-компаньон: пиксельный робот справа под панелью в играх с ботом.
// Думает, пока ходит бот; радуется и задирается, когда выигрывает; грустит, злится и закипает, когда проигрывает подряд.
// Его можно стукнуть курсором или пальцем — чем чаще, тем злее. Рисунок — SVG из «пикселей», цвета берутся из темы (app.css)
const BotPal = (() => {
  // ---------- Рисунок ----------
  // Каждый слой — набор кусков [x, y, строки]. Буква — цвет пикселя (см. COLOR), точка — пусто.
  // Корпус занимает 16×23, руки, пламя и пар выходят за его края
  const COLOR = { k: 'k', b: 'b', B: 'bd', h: 'bh', s: 's', S: 'sd', l: 'sl', g: 'g', G: 'gd', y: 'y', Y: 'yd', r: 'r', w: 'w', t: 't', c: 'c', E: 'e', R: 're', o: 'o', f: 'f', m: 'm', u: 'u', P: 'pe', v: 'v' };
  const mirror = parts => parts.map(([x, y, rows]) => {
    const w = Math.max.apply(null, rows.map(r => r.length));
    return [15 - x - (w - 1), y, rows.map(r => r.padEnd(w, '.').split('').reverse().join(''))];
  });
  const ARM_DOWN = [[-3, 7, ['.kk', 'kbb', 'kbb', 'kbb', 'kgg', 'kgG', '.kk']]];
  const ARM_UP = [[-6, 0, ['.kk...', 'kggk..', 'kgGk..', '.kbbk.', '..kbbk', '...kbb', '....kb', '.....k']]];
  const FLAME_L = ['..o', '.oo', 'ofo', 'ofo'], FLAME_R = ['o..', 'oo.', 'ofo', 'ofo'];
  const PUFF = ['.mm.', 'mmmm', '.mm.'];
  const STAR = ['.f.', 'fff', '.f.'];
  const ART = {
    base: [[0, 3, [
      '......kggk......',
      '.kkkkkkkkkkkkkk.',
      'khhhhhhhhhhhhhBk',
      'kbSSSSSSSSSSSSBk',
      'kbSllssssssssSBk',
      'kbSlsssssssssSBk',
      'kbSssssssssssSBk',
      'kbSssssssssssSBk',
      'kbSssssssssssSBk',
      'kbSssssssssssSBk',
      'kbSssssssssssSBk',
      'kbSSSSSSSSSSSSBk',
      'kbbbbbbbbbbbbbBk',
      'kbbyybbbbbbrrbBk',
      'kbbbbbbbbbbbbbBk',
      'kBBBBBBBBBBBBBBk',
      '.kkkkkkkkkkkkkk.',
      '..kbbk....kbbk..',
      '.kgggk....kgggk.',
      '.kkkkk....kkkkk.'
    ]]],
    'ant-up': [[8, 0, ['.G', 'G.', 'G.']]],
    tip: [[9, -3, ['.kk.', 'kyyk', 'kyYk', '.kk.']]],
    'ant-droop': [[8, 0, ['.GG..', 'G..G.', 'G..yY', '...kk']]],
    'arm-dl': ARM_DOWN,
    'arm-dr': mirror(ARM_DOWN),
    'arm-ul': ARM_UP,
    'arm-ur': mirror(ARM_UP),
    'rage-scr': [[3, 7, ['EEEEEEEEEE', 'EEEEEEEEEE', 'EEEEEEEEEE', 'EEEEEEEEEE', 'EEEEEEEEEE', 'EEEEEEEEEE', 'EEEEEEEEEE']]],
    'f-eyes': [[3, 9, ['..wk..wk..', '..kk..kk..']]],
    'f-blink': [[3, 10, ['..kk..kk..']]],
    'f-smile': [[3, 12, ['...k..k...', '....kk....']]],
    'f-think-l': [[3, 9, ['.wk..wk...', '.kk..kk...']]],
    'f-think-r': [[3, 9, ['...wk..wk.', '...kk..kk.']]],
    'f-think-m': [[3, 13, ['....kkk...']]],
    'f-happy': [[3, 9, ['..k....k..', '.k.k..k.k.', '..........', '..kkkkkk..', '...kttk...']]],
    'f-smug': [[3, 9, ['..wk......', '..kk..kkk.', '..........', '..k....k..', '...kktk...']]],
    'f-sad': [[3, 8, ['...k..k...', '..k....k..', '..wk..wk..', '..kk..kk..', '....kk....', '...k..k...']]],
    'f-angry': [[3, 8, ['..k....k..', '...k..k...', '..wk..kw..', '..kk..kk..', '....kk....', '...k..k...']]],
    'f-rage': [[3, 8, ['.kk....kk.', '...k..k...', '..wR..Rw..', '..........', '..kkkkkk..', '..kwwwwk..']]],
    'f-meh': [[3, 10, ['.kkk..kkk.', '..........', '..........', '...kkkk...']]],
    'f-hit': [[3, 9, ['..k....k..', '...k..k...', '..k....k..', '..........', '...kkkk...']]],
    'tear-a': [[5, 12, ['c', 'c']]],
    'tear-b': [[10, 12, ['c', 'c']]],
    'anger-a': [[-3, 0, ['.r.r.', 'rr.rr', '.....', 'rr.rr', '.r.r.']]],
    'anger-b': [[-2, 1, ['r.r', '.r.', 'r.r']]],
    'flame-a': [[1, 0, FLAME_L], [12, 0, FLAME_R], [5, -2, ['o']], [11, -4, ['f']]],
    'flame-b': [[1, 0, FLAME_R], [12, 0, FLAME_L], [4, -3, ['f']], [13, -3, ['o']]],
    'steam-a': [[-7, 0, PUFF], [18, 0, PUFF]],
    'steam-b': [[-8, -3, PUFF], [19, -3, PUFF]],
    'spark-a': [[-4, -3, STAR], [17, 1, STAR]],
    'spark-b': [[17, -4, STAR], [-4, 2, ['f']]],
    // Тема: пузырьки из антенны (Аквариум), лепесток (Сакура), искорки (Лаванда)
    'th-aqua': [[13, -5, ['u']], [12, -8, ['uu', 'uu']], [14, -11, ['u']]],
    'th-sakura': [[13, -1, ['.P', 'PP']]],
    'th-lav-a': [[-4, 3, ['.v.', 'v.v', '.v.']], [17, 11, ['v']]],
    'th-lav-b': [[18, 4, ['.v.', 'v.v', '.v.']], [-3, 12, ['v']]]
  };
  const POW = ['...f...', '...f...', '..fwf..', 'ffwwwff', '..fwf..', '...f...', '...f...'];

  // Что видно в каждом настроении
  const CALM = ['ant-up', 'tip', 'th'];
  const MOODS = {
    idle: CALM.concat(['arm-dl', 'arm-dr', 'f-eyes', 'f-blink', 'f-smile']),
    think: CALM.concat(['arm-dl', 'arm-dr', 'f-think-l', 'f-think-r', 'f-think-m']),
    greet: CALM.concat(['arm-dl', 'arm-ur', 'arm-dr', 'f-happy']),
    happy: ['ant-up', 'tip', 'arm-ul', 'arm-ur', 'f-smug', 'spark-a', 'spark-b'],
    meh: CALM.concat(['arm-dl', 'arm-dr', 'f-meh']),
    sad: ['ant-droop', 'arm-dl', 'arm-dr', 'f-sad', 'tear-a', 'tear-b'],
    angry: ['ant-up', 'tip', 'arm-dl', 'arm-dr', 'f-angry', 'anger-a', 'anger-b'],
    rage: ['ant-up', 'tip', 'arm-ul', 'arm-ur', 'rage-scr', 'f-rage', 'flame-a', 'flame-b', 'steam-a', 'steam-b']
  };
  const FACES = Object.keys(ART).filter(k => k.indexOf('f-') === 0);

  const rects = parts => parts.map(([x0, y0, rows]) => rows.map((row, dy) => {
    let out = '';
    for (let i = 0; i < row.length;) {
      const ch = row[i];
      let j = i;
      while (j < row.length && row[j] === ch) j++;
      if (ch !== '.') out += `<rect x="${x0 + i}" y="${y0 + dy}" width="${j - i}" height="1" class="p-${COLOR[ch]}"/>`;
      i = j;
    }
    return out;
  }).join('')).join('');

  function svg() {
    const g = name => `<g class="L ${name}">${rects(ART[name])}</g>`;
    const th = `<g class="L th">${g('th-aqua')}${g('th-sakura')}${g('th-lav-a')}${g('th-lav-b')}</g>`;
    const order = ['base', 'ant-up', 'tip', 'ant-droop', 'arm-dl', 'arm-dr', 'arm-ul', 'arm-ur', 'rage-scr'].concat(FACES,
      ['tear-a', 'tear-b', 'anger-a', 'anger-b', 'flame-a', 'flame-b', 'steam-a', 'steam-b', 'spark-a', 'spark-b']);
    return `<svg viewBox="0 0 16 23" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><g class="spr">${order.map(g).join('')}${th}</g></svg>`;
  }

  // ---------- Реплики ----------
  const LINES = {
    ru: {
      menu: ['Выбирай, я уже размялся.', 'Я подожду… целую миллисекунду.', 'Привет, кожаный! Сыграем?', 'Только не шахматы. Шучу, давай шахматы.'],
      greet: ['Ну, держись!', 'Процессор разогрет.', 'Готов проиграть? Шучу. Наверное.', 'Мои схемы предсказывают победу.', 'Поехали! Только потом не плачь.'],
      greet_durak: ['Козыри у меня. Наверное.', 'В дураках сегодня не я.'],
      greet_chess: ['Мат через двенадцать ходов. Шучу, через десять.', 'Я просчитал миллион вариантов. Скучно.'],
      greet_bs: ['Мои корабли спрятаны лучше твоих носков.', 'Свистать всех наверх!'],
      greet_ttt: ['Крестики-нолики? Я их придумал.', 'Центр мой. Как обычно.'],
      greet_c4: ['Четыре в ряд? Я вижу пять.', 'Фишки готовы, совесть — нет.'],
      greet_rps: ['Я уже знаю, что ты выберешь.', 'Камень? Ножницы? Хе-хе.'],
      greet_memo: ['У меня восемь гигабайт памяти. А у тебя?', 'Я запоминаю всё. Вообще всё.'],
      greet_wd: ['Слова — моя стихия. Буквально.', 'Я прочитал весь словарь. Дважды.'],
      win: ['Хе-хе. Железо не проигрывает.', 'Это было слишком легко.', 'Может, сначала потренируешься на калькуляторе?', 'Я даже кулер не включал.', 'Записал в журнал побед. Он длинный.', 'Не расстраивайся. Люди тоже иногда выигрывают.'],
      win_resign: ['Сдаёшься? Мудрое решение.', 'Белый флаг принят. Хе-хе.', 'Правильно. Сопротивление бесполезно.'],
      lose1: ['Это… это был баг.', 'Я просто разогревался…', 'Мне нужно обновление…', 'Реванш? Пожалуйста?', 'Мои транзисторы плачут.'],
      lose2: ['Опять?! Я подам жалобу разработчикам!', 'Это ВРЕМЕННО.', 'Ладно. Теперь я серьёзно.', 'Ты что, подглядываешь в мой код?!'],
      lose3: ['ДА КАК ТАК?!', 'ОШИБКА 404: ПОБЕДА НЕ НАЙДЕНА!', 'Я ПЕРЕГРЕВАЮСЬ!!!', 'ВСЁ. РЕВАНШ. СЕЙЧАС ЖЕ!', 'Признавайся, ты читер!'],
      draw: ['Ничья. Я тебя запомнил.', 'Ничья? Процессор в замешательстве.', 'Пф. Ничья не считается.'],
      hit1: ['Ай!', 'Эй!', 'Ой!', 'За что?!', 'Щекотно.', 'Бип!'],
      hit2: ['Хватит тыкать!', 'Я всё запишу в лог!', 'Ещё раз — и я обижусь.', 'Руки прочь от экрана!', 'Я не кнопка!'],
      hit3: ['ВСЁ, Я ЗОЛ!!!', 'ПЕРЕГРЕВ!!!', 'ПРЕКРАТИ НЕМЕДЛЕННО!', 'ВЫЗЫВАЮ АНТИВИРУС!', 'АААА!!!'],
      calm: ['Фух… Я спокоен. Я спокоен.', 'Ладно, проехали.', 'Перезагрузка эмоций завершена.'],
      bot_sunk: ['Бульк! Минус кораблик.', 'Попал! Хе-хе.', 'На дно!'],
      you_sunk: ['Мой кораблик!..', 'Это был мой любимый!', 'Эй, он был новый!'],
      bot_pair: ['Память не подводит.', 'Пара! Учись.'],
      you_pair: ['Повезло.', 'Чистая случайность.'],
      you_take: ['Бери-бери, не стесняйся.', 'Хе-хе, карты в дом.']
    },
    en: {
      menu: ['Pick one, I’m warmed up.', 'I’ll wait… a whole millisecond.', 'Hello, human! Fancy a game?', 'Anything but chess. Kidding, chess is fine.'],
      greet: ['Bring it on!', 'Processor warmed up.', 'Ready to lose? Kidding. Probably.', 'My circuits predict victory.', 'Let’s go! No crying later.'],
      greet_durak: ['I’ve got the trumps. Probably.', 'I won’t be the fool today.'],
      greet_chess: ['Mate in twelve. Kidding, ten.', 'I calculated a million lines. Boring.'],
      greet_bs: ['My ships hide better than your socks.', 'All hands on deck!'],
      greet_ttt: ['Tic-tac-toe? I invented it.', 'The centre is mine. As usual.'],
      greet_c4: ['Four in a row? I see five.', 'Discs ready, mercy not.'],
      greet_rps: ['I already know what you’ll pick.', 'Rock? Scissors? Heh.'],
      greet_memo: ['I have eight gigs of memory. You?', 'I remember everything. Everything.'],
      greet_wd: ['Words are my thing. Literally.', 'I read the whole dictionary. Twice.'],
      win: ['Heh. Hardware never loses.', 'That was too easy.', 'Maybe practise on a calculator first?', 'Didn’t even spin up my fan.', 'Logged in my victory journal. It’s a long one.', 'Don’t be sad. Humans win sometimes too.'],
      win_resign: ['Giving up? Wise choice.', 'White flag accepted. Heh.', 'Correct. Resistance is futile.'],
      lose1: ['That… was a bug.', 'I was just warming up…', 'I need a patch…', 'Rematch? Please?', 'My transistors are crying.'],
      lose2: ['Again?! I’m filing a bug report!', 'This is TEMPORARY.', 'Fine. Now I’m serious.', 'Are you peeking at my code?!'],
      lose3: ['HOW?!', 'ERROR 404: VICTORY NOT FOUND!', 'I’M OVERHEATING!!!', 'THAT’S IT. REMATCH. NOW!', 'Admit it, you’re cheating!'],
      draw: ['A draw. I’ll remember you.', 'A draw? My CPU is confused.', 'Pfft. Draws don’t count.'],
      hit1: ['Ow!', 'Hey!', 'Oof!', 'What was that for?!', 'That tickles.', 'Beep!'],
      hit2: ['Stop poking me!', 'I’m logging all of this!', 'Once more and I’m offended.', 'Hands off my screen!', 'I’m not a button!'],
      hit3: ['THAT’S IT, I’M MAD!!!', 'OVERHEATING!!!', 'STOP IT RIGHT NOW!', 'CALLING MY ANTIVIRUS!', 'AAAAH!!!'],
      calm: ['Phew… I’m calm. I’m calm.', 'Okay, let’s move on.', 'Emotion reboot complete.'],
      bot_sunk: ['Splash! One ship down.', 'Hit! Heh.', 'To the bottom!'],
      you_sunk: ['My little ship!..', 'That was my favourite!', 'Hey, that one was new!'],
      bot_pair: ['Memory never fails.', 'A pair! Take notes.'],
      you_pair: ['Lucky.', 'Pure chance.'],
      you_take: ['Take them, don’t be shy.', 'Heh, more cards for you.']
    }
  };

  // ---------- Состояние ----------
  const still = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const TURN_GAMES = ['durak', 'chess', 'bs', 'ttt', 'c4', 'memo'];
  let el = null, bubble = null, typed = null, rest = null, pow = null;
  const groups = {};
  let base = 'idle', anger = 0, level = 0, raged = false, hitting = false, shown = '';
  let streak = 0, room = null, greetUntil = 0, lastEvent = 0;
  let sayTimer = 0, typeTimer = 0, hitTimer = 0, decayTimer = 0, greetTimer = 0;
  const lastPick = {};

  function build() {
    el = document.createElement('button');
    el.type = 'button';
    el.className = 'bp';
    el.hidden = true;
    el.setAttribute('data-i18n-aria', 'botPoke');
    el.innerHTML = svg() + '<span class="bp-say" aria-hidden="true" hidden><span></span><span class="bp-rest"></span></span>' +
      `<span class="bp-pow" aria-hidden="true" hidden><svg viewBox="0 0 7 7" shape-rendering="crispEdges">${rects([[0, 0, POW]])}</svg></span>`;
    qsa('.L', el).forEach(g => { groups[g.classList[1]] = g; });
    bubble = el.querySelector('.bp-say');
    typed = bubble.firstChild;
    rest = bubble.lastChild;
    pow = el.querySelector('.bp-pow');
    // Удар: по нажатию, без ожидания отпускания; с клавиатуры — Enter или пробел
    el.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      hit(e.clientX - r.left, e.clientY - r.top);
    });
    el.addEventListener('click', e => { if (e.detail === 0) hit(el.offsetWidth / 2, el.offsetHeight / 3); });
    $('bar').appendChild(el);
  }

  function apply() {
    const mood = anger >= 6 ? 'rage' : anger >= 3 ? 'angry' : base;
    const key = mood + (hitting ? '+hit' : '');
    if (key === shown) return;
    shown = key;
    el.setAttribute('data-mood', mood);
    el.toggleAttribute('data-hit', hitting);
    const on = MOODS[mood].slice();
    if (hitting) { for (let i = on.length - 1; i >= 0; i--) if (FACES.indexOf(on[i]) >= 0) on.splice(i, 1); on.push('f-hit'); }
    Object.keys(groups).forEach(n => {
      if (n === 'base' || n.indexOf('th-') === 0) return; // корпус виден всегда, слои темы внутри th показывает CSS
      groups[n].style.display = on.indexOf(n) >= 0 ? '' : 'none';
    });
  }

  // ---------- Речь: «печатает» по букве с писком, как в старых играх ----------
  function pick(pool) {
    const arr = (LINES[lang] || LINES.ru)[pool];
    if (!arr || !arr.length) return '';
    let i = Math.floor(Math.random() * arr.length);
    if (arr.length > 1 && i === lastPick[pool]) i = (i + 1) % arr.length;
    lastPick[pool] = i;
    return arr[i];
  }
  function say(pool) {
    const text = pick(pool);
    if (!text || el.hidden) return;
    clearTimeout(sayTimer);
    clearInterval(typeTimer);
    bubble.hidden = false;
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.classList.add('pop');
    if (still()) { typed.textContent = text; rest.textContent = ''; }
    else {
      let n = 0;
      typed.textContent = '';
      rest.textContent = text;
      typeTimer = setInterval(() => {
        n++;
        typed.textContent = text.slice(0, n);
        rest.textContent = text.slice(n);
        if (n % 3 === 1 && text[n - 1] !== ' ') sfx.play('blip');
        if (n >= text.length) clearInterval(typeTimer);
      }, 32);
    }
    sayTimer = setTimeout(hush, 1900 + text.length * 55);
  }
  function hush() {
    clearTimeout(sayTimer);
    clearInterval(typeTimer);
    if (bubble) bubble.hidden = true;
  }

  // ---------- Удары ----------
  function hit(x, y) {
    if (el.hidden) return;
    anger = Math.min(anger + 1, 10);
    const lv = anger >= 6 ? 3 : anger >= 3 ? 2 : 1;
    sfx.play('bonk');
    haptic(lv === 3 ? 'medium' : 'light');
    pow.hidden = true;
    pow.style.left = Math.max(4, Math.min(el.offsetWidth - 4, x)) + 'px';
    pow.style.top = Math.max(4, Math.min(el.offsetHeight - 4, y)) + 'px';
    void pow.offsetWidth;
    pow.hidden = false;
    hitting = true;
    clearTimeout(hitTimer);
    hitTimer = setTimeout(() => { hitting = false; pow.hidden = true; apply(); }, 260);
    // Реплика — на каждый новый уровень злости и не чаще раза в секунду внутри уровня
    const now = Date.now();
    if (lv !== level || now - hit.said > 1100) { say('hit' + lv); hit.said = now; }
    if (lv === 3 && level < 3) { sfx.play('grr'); raged = true; }
    level = lv;
    clearInterval(decayTimer);
    decayTimer = setInterval(cool, 1500);
    apply();
  }
  hit.said = 0;
  // Остывает по шагу в полторы секунды; после вспышки ярости — признаётся, что успокоился
  function cool() {
    if (anger <= 0) { clearInterval(decayTimer); return; }
    anger--;
    level = anger >= 6 ? 3 : anger >= 3 ? 2 : anger > 0 ? 1 : 0;
    if (raged && level <= 1) { raged = false; say('calm'); }
    apply();
  }

  // ---------- Реакция на ход партии ----------
  function botTurn(s) {
    const g = s.g;
    if (!g || g.winner !== null || TURN_GAMES.indexOf(s.kind) < 0) return false;
    if (s.kind === 'bs' && g.phase !== 'play') return false;
    return !myTurnIn(s);
  }
  function calmMood(s) {
    if (Date.now() < greetUntil) return 'greet';
    return botTurn(s) ? 'think' : 'idle';
  }
  function endMood(s, speak) {
    const r = overResult(s.g);
    if (r.kind === 'lose') { // победил бот
      streak = 0;
      base = 'happy';
      if (speak) say(s.g.resigned === s.me ? 'win_resign' : 'win');
    } else if (r.kind === 'win') {
      if (speak) streak++;
      const n = Math.max(1, streak);
      base = n >= 3 ? 'rage' : n === 2 ? 'angry' : 'sad';
      if (speak) { say('lose' + Math.min(n, 3)); if (n >= 3) sfx.play('grr'); }
    } else {
      base = 'meh';
      if (speak) say('draw');
    }
  }
  // Реплики посреди партии — изредка, чтобы не надоедал
  function events(pg, g, s) {
    const now = Date.now();
    if (now - lastEvent < 5000 || g.winner !== null) return;
    let pool = null, p = 1;
    if (s.kind === 'bs' && g.last && g.last.res === 'sunk' && JSON.stringify(g.last) !== JSON.stringify(pg.last)) pool = g.last.by === s.me ? 'you_sunk' : 'bot_sunk';
    else if (s.kind === 'memo' && g.scores && pg.scores) {
      if (g.scores[1 - s.me] > pg.scores[1 - s.me]) { pool = 'bot_pair'; p = 0.4; }
      else if (g.scores[s.me] > pg.scores[s.me]) { pool = 'you_pair'; p = 0.3; }
    } else if (s.kind === 'durak' && g.taking && !pg.taking && g.def === s.me) { pool = 'you_take'; p = 0.6; }
    if (pool && Math.random() < p) { lastEvent = now; say(pool); }
  }

  function update(prev, s) {
    if (!el) return;
    const on = !!(s && s.isBot && !s.spec && s.me >= 0);
    document.body.classList.toggle('has-bot', on);
    if (!on) {
      if (!el.hidden) { el.hidden = true; hush(); }
      if (!s) { room = null; streak = 0; }
      return;
    }
    const first = el.hidden || room !== s.code;
    el.hidden = false;
    if (room !== s.code) { room = s.code; streak = 0; anger = 0; level = 0; raged = false; }
    const g = s.g;
    if (!s.kind || !g) {
      base = 'idle';
      greetUntil = 0;
      if (first || (prev && prev.kind)) say('menu');
    } else if (!prev || prev.gid !== s.gid || !prev.g) {
      // Новая партия (или вход в идущую после перезагрузки страницы)
      if (g.winner !== null) endMood(s, false);
      else if (prev && prev.gid !== s.gid) {
        greetUntil = Date.now() + 2400;
        clearTimeout(greetTimer);
        greetTimer = setTimeout(() => { if (S && S.isBot) { base = calmMood(S); apply(); } }, 2500);
        say(Math.random() < 0.5 && LINES.ru['greet_' + s.kind] ? 'greet_' + s.kind : 'greet');
        base = 'greet';
      } else base = calmMood(s);
    } else if (g.winner !== null && prev.g.winner === null) endMood(s, true);
    else if (g.winner === null) { base = calmMood(s); events(prev.g, g, s); }
    apply();
  }

  // Показать настроение напрямую (для проверок и скриншотов)
  function mood(m) {
    if (!MOODS[m]) return false;
    base = m;
    anger = 0;
    apply();
    return true;
  }

  build();
  return { update, hit, mood, say };
})();
