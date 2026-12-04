'use strict';
// Словари для бота в Wordies: загадывает слово и отгадывает слово игрока.
// Только нарицательные существительные в именительном падеже, «ё» записана как «е».

const RU = `луна река гора роза лиса рыба вода зима лето мост снег лист торт слон волк кино море поле окно утро небо сова игра
парк путь стол стул шарф тигр ежик сыр
кошка книга ветер город дождь школа песня птица улица рынок весна осень ягода груша слива сосна берег замок голос олень
зебра белка пчела мышка озеро спорт карта ложка вилка чашка диван лампа ручка сумка шапка обувь носок лимон банан поезд
жираф пирог салат сахар мечта радио ветка трава туча гроза буква слово точка число линия фото
гитара машина дорога письмо музыка неделя погода солнце звезда ракета облако радуга яблоко огурец космос комета кролик
собака лошадь корова курица кресло куртка остров сказка капля подушка ковер окошко зеркало пустыня
морковь капуста картина подарок планета корабль самолет автобус ромашка тюльпан бабочка медведь дельфин пингвин кенгуру
шахматы конфета тарелка праздник апельсин черепаха шоколад мороженое библиотека`;

const EN = `bird book cake door fish frog gift king lake lamp leaf lion moon nest rain ring rose ship snow star tree wolf wind song
apple beach bread chair cloud dream earth field flame ghost grape heart horse house juice knife lemon light money mouse
music night ocean paper party piano plant queen river robot sheep smile snake space spoon storm sugar table tiger train
water whale world zebra
garden guitar island jacket kitten letter monkey orange pencil planet rabbit rocket school silver spring summer winter
window forest castle bridge candle carrot cookie doctor dragon flower friend pirate puzzle
balloon blanket chicken diamond dolphin giraffe holiday kitchen library penguin rainbow unicorn pumpkin morning picture
teacher`;

const LISTS = {
  ru: [...new Set(RU.split(/\s+/).filter(Boolean))],
  en: [...new Set(EN.split(/\s+/).filter(Boolean))]
};
const FREQ = { ru: 'оеаинтсрвлкмдпуяыьгзбчйхжшюцщэф', en: 'etaoinshrdlcumwfgypbvkjxqz' };

function wordFor(lang) {
  const list = LISTS[lang] || LISTS.ru;
  const fit = list.filter(w => w.length >= 5 && w.length <= 7);
  return fit[(Math.random() * fit.length) | 0];
}

// Следующая догадка: слово из словаря, совместимое со всеми подсказками,
// иначе — строка из известных букв (сервер сам расставит пробелы по шаблону)
function guessFor(lang, pat, guesses, score) {
  const list = LISTS[lang] || LISTS.ru;
  const n = pat.replace(/ /g, '').length;
  const withSpaces = s => { let k = 0; return [...pat].map(ch => ch === ' ' ? ' ' : s[k++]).join(''); };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const tried = new Set(guesses.map(x => x.w.replace(/ /g, '')));
  const cands = list.filter(w => w.length === n && !tried.has(w) && guesses.every(x => same(score(withSpaces(w), x.w), x.r)));
  if (cands.length) return cands[(Math.random() * cands.length) | 0];

  const green = Array(n).fill(null), notAt = Array.from({ length: n }, () => new Set());
  const present = new Set(), absent = new Set();
  for (const x of guesses) {
    const letters = x.w.replace(/ /g, ''), res = x.r.filter(v => v !== -1);
    for (let i = 0; i < n; i++) {
      const ch = letters[i];
      if (res[i] === 2) { green[i] = ch; present.add(ch); }
      else if (res[i] === 1) { notAt[i].add(ch); present.add(ch); }
      else notAt[i].add(ch);
    }
    for (let i = 0; i < n; i++) if (res[i] === 0 && !present.has(letters[i])) absent.add(letters[i]);
  }
  const used = new Set();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (green[i]) { out.push(green[i]); continue; }
    const yel = [...present].find(ch => !notAt[i].has(ch) && !used.has(ch) && !green.includes(ch));
    const ch = yel || [...(FREQ[lang] || FREQ.ru)].find(c => !absent.has(c) && !notAt[i].has(c) && !used.has(c)) || (FREQ[lang] || FREQ.ru)[i % 5];
    used.add(ch);
    out.push(ch);
  }
  return out.join('');
}

module.exports = { wordFor, guessFor, LISTS };
