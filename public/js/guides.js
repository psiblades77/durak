'use strict';
// Правила и советы ко всем играм на двух языках. Открываются листом «Как играть»: кнопкой «?» в игре,
// из меню «Ещё», из списка игр на главном экране и с экрана выбора игры. Тексты сверены с правилами на сервере.
// Раздел: [заголовок, пункты, нумерованный ли список]

const GUIDES = {
  ru: {
    durak: {
      meta: '2–4 игрока · есть бот · подкидной и переводной',
      goal: 'Избавиться от всех карт. Кто остался с картами последним — «дурак».',
      parts: [
        ['Раздача', [
          'Колода из 36 карт: от шестёрки до туза. Каждому раздают по 6 карт.',
          'Нижняя карта колоды лежит открытой, её масть — козырная.',
          'Первым ходит тот, у кого младший козырь.'
        ]],
        ['Ход', [
          'Нападающий кладёт любую карту. Защищающийся — следующий по кругу — бьёт её старшей картой той же масти или любым козырем. Козырь бьётся только старшим козырем.',
          'Подкидывать можно карты того же достоинства, что уже есть на столе. Если играют трое или четверо, подкидывают все, кроме защищающегося.',
          'До первого «Бито» в партии — не больше 5 карт атаки, дальше — не больше 6. И не больше, чем карт на руке у защищающегося.',
          'Отбились от всего — нажимают «Бито»: карты уходят в сброс, и защищавшийся ходит следующим.',
          'Не можете отбиться — «Беру». Нападающие могут подкинуть ещё, потом вы забираете все карты со стола и пропускаете ход.',
          'После хода все добирают карты из колоды до шести: сначала нападавшие, защищавшийся — последним.'
        ], true],
        ['Переводной дурак', [
          'Пока вы не побили ни одной карты, можно положить карту того же достоинства — и защищаться придётся следующему игроку.',
          'Перевести можно, если у следующего игрока хватит карт, чтобы отбиться от всех карт на столе.'
        ]],
        ['Конец игры', [
          'Когда колода закончилась, игроки без карт выходят. Последний, у кого остались карты, — дурак.',
          'Если все избавились от карт одновременно — ничья.'
        ]],
        ['Советы', [
          'Подсвеченные карты в руке — те, которыми сейчас можно сходить.',
          'Берегите козыри и тузы на конец партии, когда колода опустеет.',
          'Ходите с мелких карт и подкидывайте пары — так проще заставить соперника взять.'
        ]]
      ]
    },
    chess: {
      meta: '2 игрока · есть бот',
      goal: 'Поставить мат: атаковать короля соперника так, чтобы ему некуда было уйти и нечем закрыться.',
      parts: [
        ['Как ходить', [
          'Нажмите на свою фигуру — подсветятся клетки, куда она может пойти. Нажмите на клетку, чтобы сходить.',
          'Белые ходят первыми. Доска всегда повёрнута к вам вашими фигурами.',
          'Ход, после которого ваш король оказался бы под шахом, сделать нельзя.'
        ]],
        ['Особые ходы', [
          'Рокировка: король идёт на две клетки к ладье, ладья встаёт рядом с другой стороны. Нельзя, если король или эта ладья уже ходили, король под шахом или проходит через атакованное поле.',
          'Взятие на проходе: если пешка соперника прошла две клетки и встала рядом с вашей, её можно взять сразу следующим ходом, как будто она сходила на одну.',
          'Превращение: пешка, дошедшая до последнего ряда, становится ферзём, ладьёй, слоном или конём на ваш выбор.'
        ]],
        ['Ничья', [
          'Пат: у игрока нет ни одного хода, но его король не под шахом.',
          'Недостаточно фигур для мата, 50 ходов подряд без взятий и ходов пешкой, троекратное повторение позиции.',
          'По соглашению: кнопка «Ничья» предлагает её сопернику.'
        ]],
        ['Советы', [
          'Займите центр, быстро выведите коней и слонов и рокируйтесь пораньше.',
          'Перед ходом проверьте, не остаётся ли фигура без защиты.'
        ]]
      ]
    },
    bs: {
      meta: '2 игрока · есть бот',
      goal: 'Первым потопить все 10 кораблей соперника.',
      parts: [
        ['Флот', [
          'Поле 10×10. У каждого один четырёхпалубный корабль, два трёхпалубных, три двухпалубных и четыре однопалубных.',
          'Корабли стоят по горизонтали или вертикали и не касаются друг друга даже углами.'
        ]],
        ['Расстановка', [
          'Флот уже расставлен случайно. Кнопка «Случайно» перемешивает его заново.',
          'Чтобы передвинуть корабль, нажмите на него, а потом на клетку. Чтобы повернуть — нажмите на выбранный корабль ещё раз или на «Повернуть».',
          'Когда всё готово, нажмите «В бой!». Соперник ваших кораблей не видит.'
        ], true],
        ['Бой', [
          'Кто стреляет первым, решает жребий. Нажмите на клетку на поле соперника.',
          'Точка — мимо, ход переходит сопернику. Крестик — попадание, стреляйте ещё раз.',
          'Когда корабль потоплен, клетки вокруг него отмечаются сами: кораблей там быть не может.',
          'Полоски под полем соперника — его корабли: погасшие уже потоплены. Ниже — ваше поле и выстрелы соперника по нему.'
        ]],
        ['Советы', [
          'Попали — стреляйте по соседним клеткам слева, справа, сверху и снизу, а когда поймёте направление, добивайте вдоль линии.',
          'Пока ищете большие корабли, стреляйте через клетку, в шахматном порядке.',
          'Не прижимайте весь флот к краям: однопалубные, разбросанные по полю, найти труднее всего.'
        ]]
      ]
    },
    ttt: {
      meta: '2 игрока · есть бот',
      goal: 'Первым поставить три своих знака в ряд: по горизонтали, вертикали или диагонали.',
      parts: [
        ['Как ходить', [
          'Игроки по очереди ставят свой знак в любую свободную клетку. Первыми ходят крестики.',
          'Поле заполнено, а ряда ни у кого нет — ничья.'
        ]],
        ['Советы', [
          'Сильнее всего начинать с центра или угла.',
          'Если у соперника два знака в линию, сразу закройте третью клетку.',
          'Ищите «вилку» — ход, после которого у вас две угрозы сразу: обе закрыть не получится.'
        ]]
      ]
    },
    c4: {
      meta: '2 игрока · есть бот',
      goal: 'Первым выстроить четыре фишки своего цвета в ряд: по горизонтали, вертикали или диагонали.',
      parts: [
        ['Как ходить', [
          'Нажмите на столбец — фишка упадёт в самую нижнюю свободную ячейку.',
          'Ходят по очереди. В заполненный столбец фишку не бросить.',
          'Все 42 ячейки заняты, а ряда нет — ничья.'
        ]],
        ['Советы', [
          'Средний столбец самый ценный: через него проходит больше всего линий.',
          'Смотрите, что окажется над вашей фишкой: иногда ход даёт сопернику опору для победной четвёрки.',
          'Стройте две угрозы одновременно.'
        ]]
      ]
    },
    memo: {
      meta: '2 игрока · есть бот',
      goal: 'Найти больше пар, чем соперник.',
      parts: [
        ['Как ходить', [
          'На поле 16 закрытых карточек — 8 пар.',
          'За ход откройте две карточки. Совпали — пара ваша, и вы ходите ещё раз.',
          'Не совпали — через секунду они закроются, и ход перейдёт к сопернику.',
          'Когда все пары найдены, побеждает тот, у кого их больше. Поровну — ничья.'
        ], true],
        ['Советы', [
          'Запоминайте все открытые карточки, в том числе те, что открывал соперник.',
          'Первой открывайте карточку, которую ещё никто не видел: если она совпадёт со знакомой, вы знаете, где вторая.'
        ]]
      ]
    },
    wd: {
      meta: '2 игрока · есть бот',
      goal: 'Отгадать слово за 6 попыток или загадать такое, которое соперник не отгадает.',
      parts: [
        ['Как играть', [
          'Решите, кто загадывает. Он пишет слово или фразу: 3–15 символов, только буквы и пробелы.',
          'Второй вводит вариант с тем же числом букв. Это не обязательно настоящее слово.',
          'Буквы подсвечиваются: зелёная — есть в слове и стоит на своём месте, жёлтая — есть в слове, но в другом месте, серая — такой буквы нет.',
          'Отгадал за 6 попыток — победа отгадывающего. Нет — победа загадавшего.'
        ], true],
        ['Советы', [
          'Начинайте со слов с частыми и разными буквами.',
          'Буква «ё» считается за «е».',
          'Под полем собраны все проверенные буквы и их цвета.'
        ]]
      ]
    },
    rps: {
      meta: '2 игрока · есть бот',
      goal: 'Первым выиграть три раунда.',
      parts: [
        ['Как играть', [
          'Оба выбирают одновременно и втайне друг от друга. Видно только, что соперник уже выбрал.',
          'Камень бьёт ножницы, ножницы режут бумагу, бумага накрывает камень.',
          'Одинаковый выбор — ничья, раунд не засчитывается.'
        ]],
        ['Советы', [
          'Люди редко показывают один и тот же жест три раза подряд.',
          'Проиграв, многие переходят на жест, который побил бы их прошлый.'
        ]]
      ]
    },
    pk: {
      meta: '2–4 игрока · только с людьми',
      goal: 'Первым угадать тайную категорию другого игрока — правило, по которому он берёт вещи в поход.',
      parts: [
        ['Подготовка', [
          'Каждый придумывает свою категорию. Например: «всё красное», «на букву К», «то, что можно съесть», «то, что с колёсами».',
          'Свою категорию видите только вы. Остальные узнают её в конце игры.'
        ]],
        ['Ход', [
          'Игроки ходят по очереди. В свой ход назовите предмет: «Я иду в поход и беру с собой… арбуз».',
          'Вопрос задаётся следующему игроку, а если играют трое или четверо — тому, кого вы выберете.',
          'Он сверяет предмет со своей категорией и отвечает: «Берёт» — подходит, или «Не берёт» — не подходит.',
          'После ответа решите: попробовать угадать его категорию или нажать «Дальше» и передать ход.',
          'Угадываете — напишите категорию своими словами. Тот, у кого спрашивали, решает, «Верно» это или «Неверно». Ответ, близкий по смыслу, стоит засчитать.',
          'Угадали — вы победили. Не угадали — ход переходит следующему.'
        ], true],
        ['Как вычислить категорию', [
          'Все вопросы и ответы остаются в журнале. Следите и за чужими ходами: они тоже подсказывают категории.',
          'Сначала называйте очень разные предметы: большие и маленькие, живые и неживые, еду и технику.',
          'Получили «Берёт» — проверьте догадку предметом, который под неё подходит, но не похож на прошлый.',
          '«Не берёт» тоже полезен: отказы сужают круг не хуже согласий.'
        ]],
        ['Пример', [
          'У Маши категория «всё жёлтое».',
          'Петя: «Беру с собой банан». Маша: «Берёт». Угадывать сразу рано — Петя жмёт «Дальше».',
          'В следующие ходы: «Беру лимон» — «Берёт», «Беру огурец» — «Не берёт».',
          'Петя: «Жёлтые вещи?» Маша нажимает «Верно» — Петя победил.'
        ]],
        ['Честная игра', [
          'Отвечайте строго по своей категории, иначе её невозможно угадать.',
          'Не загадывайте слишком простое или слишком хитрое правило: его должно быть реально вычислить за несколько вопросов.',
          'Кнопка «Закончить и раскрыть категории» завершает игру без победителя и показывает, что загадал каждый.'
        ]]
      ]
    },
    pt: {
      meta: '2 игрока · только с людьми',
      goal: 'Это не соревнование: рисуем и смотрим, что получилось.',
      parts: [
        ['Режимы', [
          '«Нарисовать друг друга» — каждый рисует соперника в случайном стиле: аниме, киберпанк, пиксель-арт…',
          '«Одна тема на двоих» — оба рисуют одно и то же, например «космический кот».'
        ]],
        ['Как рисовать', [
          'Рисуйте пальцем или мышью. Под холстом — цвета, толщина кисти, ластик, отмена и очистка.',
          'Нажмите «Готово», чтобы отправить рисунок. Изменить его после этого нельзя.',
          'Когда закончат оба, рисунки появятся рядом. Их можно сохранить на устройство.'
        ]],
        ['Советы', [
          'Смешные детали важнее точности.',
          'Договоритесь в чате о времени, например 3 минуты на рисунок.'
        ]]
      ]
    }
  },

  en: {
    durak: {
      meta: '2–4 players · bot available · classic and transfer',
      goal: 'Get rid of all your cards. The last player left holding cards is the durak — the fool.',
      parts: [
        ['Deal', [
          'A 36-card deck, sixes to aces. Everyone gets 6 cards.',
          'The bottom card of the deck lies face up; its suit is trumps.',
          'The player with the lowest trump attacks first.'
        ]],
        ['A turn', [
          'The attacker plays any card. The defender, the next player around, beats it with a higher card of the same suit or with any trump. A trump can only be beaten by a higher trump.',
          'Attackers may add cards of any rank already on the table. With 3–4 players everyone except the defender can add.',
          'Until the first “Pass” of the game, at most 5 attacking cards; after that, at most 6. Never more than the defender holds.',
          'When every card is beaten, players press “Pass”: the cards are discarded and the defender attacks next.',
          'Can’t defend? Press “Take”. Attackers may add more, then you pick up everything on the table and lose your turn.',
          'After each turn everyone draws back up to six: attackers first, the defender last.'
        ], true],
        ['Transfer Durak', [
          'Before you beat any card, you may play a card of the same rank to pass the attack on to the next player.',
          'You can only transfer if the next player holds enough cards to face everything on the table.'
        ]],
        ['End of the game', [
          'Once the deck runs out, players with no cards are out. The last one holding cards is the fool.',
          'If everyone runs out at the same time, it’s a draw.'
        ]],
        ['Tips', [
          'Highlighted cards in your hand are the ones you can play right now.',
          'Save trumps and aces for the endgame, when the deck is empty.',
          'Lead with low cards and add pairs — that makes your opponent take.'
        ]]
      ]
    },
    chess: {
      meta: '2 players · bot available',
      goal: 'Checkmate: attack the enemy king so that it can neither escape nor be shielded.',
      parts: [
        ['Moving', [
          'Tap one of your pieces to see where it can go, then tap a square to move.',
          'White moves first. The board always shows your pieces at the bottom.',
          'You can’t make a move that leaves your own king in check.'
        ]],
        ['Special moves', [
          'Castling: the king moves two squares towards a rook, and the rook lands on its other side. Not allowed if the king or that rook has moved, the king is in check, or it would pass through an attacked square.',
          'En passant: if an enemy pawn advances two squares and lands next to yours, you may capture it on the very next move as if it had moved one.',
          'Promotion: a pawn reaching the last rank becomes a queen, rook, bishop or knight — your choice.'
        ]],
        ['Draws', [
          'Stalemate: the player to move has no legal moves but isn’t in check.',
          'Insufficient material to mate, 50 moves without a capture or pawn move, or the same position three times.',
          'By agreement: the “Draw” button offers one to your opponent.'
        ]],
        ['Tips', [
          'Control the centre, develop knights and bishops early and castle soon.',
          'Before each move, check that you aren’t leaving a piece undefended.'
        ]]
      ]
    },
    bs: {
      meta: '2 players · bot available',
      goal: 'Be the first to sink all 10 enemy ships.',
      parts: [
        ['The fleet', [
          'A 10×10 grid. Each player has one 4-deck ship, two 3-deck ships, three 2-deck ships and four 1-deck ships.',
          'Ships lie horizontally or vertically and never touch each other, not even at the corners.'
        ]],
        ['Placing ships', [
          'Your fleet starts in a random layout. “Shuffle” makes a new one.',
          'To move a ship, tap it and then tap a cell. To rotate it, tap the selected ship again or press “Rotate”.',
          'When you’re happy, press “Ready!”. Your opponent can’t see your ships.'
        ], true],
        ['Battle', [
          'A coin toss decides who fires first. Tap a cell on your opponent’s grid.',
          'A dot is a miss and the turn passes. A cross is a hit — fire again.',
          'When a ship sinks, the cells around it are marked automatically: no ship can be there.',
          'The bars under the enemy grid are its ships; faded ones are sunk. Below is your own grid with the enemy’s shots.'
        ]],
        ['Tips', [
          'After a hit, try the cells left, right, above and below; once you know the direction, follow the line.',
          'While hunting big ships, fire at every other cell in a checkerboard pattern.',
          'Don’t hug the edges with your whole fleet: single-deck ships scattered across the grid are the hardest to find.'
        ]]
      ]
    },
    ttt: {
      meta: '2 players · bot available',
      goal: 'Be first to get three of your marks in a row — across, down or diagonally.',
      parts: [
        ['Moving', [
          'Players take turns placing their mark in any empty cell. X goes first.',
          'If the grid fills up with no line, it’s a draw.'
        ]],
        ['Tips', [
          'The centre or a corner is the strongest first move.',
          'If your opponent has two in a line, block the third cell at once.',
          'Look for a fork — a move that creates two threats at once. Both can’t be blocked.'
        ]]
      ]
    },
    c4: {
      meta: '2 players · bot available',
      goal: 'Be first to line up four discs of your colour — across, down or diagonally.',
      parts: [
        ['Moving', [
          'Tap a column and your disc drops to the lowest free slot.',
          'Players take turns. A full column takes no more discs.',
          'If all 42 slots fill with no line of four, it’s a draw.'
        ]],
        ['Tips', [
          'The middle column is the most valuable: the most lines pass through it.',
          'Watch what lands above your disc — a move can give your opponent the support for a winning four.',
          'Build two threats at once.'
        ]]
      ]
    },
    memo: {
      meta: '2 players · bot available',
      goal: 'Find more pairs than your opponent.',
      parts: [
        ['Moving', [
          'There are 16 face-down cards — 8 pairs.',
          'On your turn, flip two cards. A match is yours, and you go again.',
          'No match — they flip back after a second and the turn passes.',
          'When all pairs are found, the player with more pairs wins. Equal pairs — a draw.'
        ], true],
        ['Tips', [
          'Remember every card that has been shown, including your opponent’s flips.',
          'Flip an unseen card first: if it matches one you remember, you know where its pair is.'
        ]]
      ]
    },
    wd: {
      meta: '2 players · bot available',
      goal: 'Guess the word in 6 tries — or set one your opponent can’t guess.',
      parts: [
        ['How to play', [
          'Decide who sets the word. They enter a word or phrase of 3–15 characters, letters and spaces only.',
          'The other player enters a guess with the same number of letters. It doesn’t have to be a real word.',
          'Letters light up: green — in the word and in the right spot; yellow — in the word but elsewhere; grey — not in the word.',
          'Guess it within 6 tries and the guesser wins. Otherwise the setter wins.'
        ], true],
        ['Tips', [
          'Open with words full of common, different letters.',
          'Every letter you’ve tried and its colour is collected under the grid.'
        ]]
      ]
    },
    rps: {
      meta: '2 players · bot available',
      goal: 'Be first to win three rounds.',
      parts: [
        ['How to play', [
          'Both players choose at the same time, in secret. You only see that your opponent has chosen.',
          'Rock crushes scissors, scissors cut paper, paper covers rock.',
          'The same choice is a tie and the round doesn’t count.'
        ]],
        ['Tips', [
          'People rarely throw the same sign three times in a row.',
          'After a loss, many players switch to the sign that would have beaten their last one.'
        ]]
      ]
    },
    pk: {
      meta: '2–4 players · people only',
      goal: 'Be first to guess another player’s secret category — the rule for what they let you take camping.',
      parts: [
        ['Setup', [
          'Everyone invents a category. For example: “red things”, “starts with K”, “things you can eat”, “things with wheels”.',
          'Only you can see your category. Everyone else learns it at the end.'
        ]],
        ['A turn', [
          'Players take turns. On yours, name an item: “I’m going camping and I’m taking… a watermelon.”',
          'You ask the next player — or, with 3–4 players, whoever you choose.',
          'They check the item against their category and answer “Can come” if it fits or “Can’t” if it doesn’t.',
          'After the answer, either try to guess their category or press “Skip” to pass the turn.',
          'To guess, write the category in your own words. The player you asked decides whether it’s “Correct” or “Wrong”. A guess that means the same thing should count.',
          'Guess right and you win. Guess wrong and the turn passes on.'
        ], true],
        ['Cracking a category', [
          'Every question and answer stays in the log. Watch other players’ turns too — they give clues as well.',
          'Start with very different items: big and small, living and not, food and gadgets.',
          'Got a “Can come”? Test your theory with an item that fits it but is unlike the last one.',
          'A “Can’t” is just as useful: refusals narrow things down as much as yeses.'
        ]],
        ['Example', [
          'Masha’s category is “yellow things”.',
          'Peter: “I’m taking a banana.” Masha: “Can come.” Too early to guess, so Peter presses “Skip”.',
          'Over the next turns: “A lemon” — “Can come”; “A cucumber” — “Can’t”.',
          'Peter: “Yellow things?” Masha presses “Correct” and Peter wins.'
        ]],
        ['Fair play', [
          'Answer strictly by your category, or nobody can ever guess it.',
          'Pick a rule that isn’t too obvious or too tricky: it should be possible to crack in a few questions.',
          '“End & reveal categories” finishes the game with no winner and shows everyone’s category.'
        ]]
      ]
    },
    pt: {
      meta: '2 players · people only',
      goal: 'Not a contest: draw and enjoy the results.',
      parts: [
        ['Modes', [
          '“Draw each other” — each of you draws the other in a random style: anime, cyberpunk, pixel art…',
          '“One topic for both” — you both draw the same thing, such as “space cat”.'
        ]],
        ['Drawing', [
          'Draw with your finger or mouse. Under the canvas are colours, brush sizes, an eraser, undo and clear.',
          'Press “Done” to submit your drawing. You can’t change it afterwards.',
          'When you both finish, the drawings appear side by side, and you can save them.'
        ]],
        ['Tips', [
          'Funny details matter more than accuracy.',
          'Agree on a time limit in the chat, say 3 minutes per drawing.'
        ]]
      ]
    }
  }
};

let guideKind = null;
function guideHtml(k) {
  const G = GUIDES[lang][k];
  if (!G) return '';
  return `<p class="guide-meta">${esc(G.meta)}</p>` +
    `<div class="guide-goal"><b>${tr('Цель', 'Goal')}</b><span>${esc(G.goal)}</span></div>` +
    G.parts.map(([h, items, ordered]) => {
      const tag = ordered ? 'ol' : 'ul';
      return `<section class="guide-part"><h3>${esc(h)}</h3><${tag}>${items.map(x => `<li>${esc(x)}</li>`).join('')}</${tag}></section>`;
    }).join('');
}

// Лист «Как играть»: сверху значки всех игр — можно переключаться, не закрывая лист
function openGuide(k) {
  if (!GUIDES[lang][k]) k = GAME_ORDER[0];
  guideKind = k;
  $('guideTabs').innerHTML = GAME_ORDER.map(g => `<button class="gchip${g === k ? ' on' : ''}" data-guide="${g}" style="--tint:${GAME_TINT[g]}" aria-label="${esc(I18N[lang].games[g][0])}" title="${esc(I18N[lang].games[g][0])}">${icon('g_' + g)}</button>`).join('');
  $('guideTitle').textContent = I18N[lang].games[k][0];
  $('guideBody').innerHTML = guideHtml(k);
  const sheet = $('guideSheet');
  const wasOpen = !sheet.hidden;
  showModal('guideSheet');
  sheet.scrollTop = 0;
  $('guideBody').scrollTop = 0;
  const on = $('guideTabs').querySelector('.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center', behavior: wasOpen ? 'smooth' : 'auto' });
}
const closeGuide = () => { guideKind = null; hideModal('guideSheet'); };
