// Язык интерфейса: выбранный в настройках, а по умолчанию («Авто») — по браузеру и региону.
// Подключается обычным (не defer) скриптом в <head>: язык известен до первой отрисовки,
// и у англоязычных гостей не мелькает русский текст из разметки. Общий для index.html и privacy.html.
(function () {
  // Языки, носителям которых русский обычно понятнее английского (Россия, Беларусь, Казахстан, Средняя Азия, Кавказ)
  var RU_LANGS = ['ru', 'be', 'kk', 'ky', 'uz', 'tg', 'tk', 'hy', 'az', 'tt', 'ba', 'cv', 'sah', 'ce', 'os'];
  // Часовые пояса тех же стран — на случай, если в браузере нет ни одного из этих языков и нет английского
  var RU_ZONES = ('Europe/Moscow Europe/Kaliningrad Europe/Samara Europe/Volgograd Europe/Saratov Europe/Ulyanovsk ' +
    'Europe/Astrakhan Europe/Kirov Europe/Simferopol Europe/Minsk Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk ' +
    'Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Khandyga ' +
    'Asia/Vladivostok Asia/Ust-Nera Asia/Magadan Asia/Sakhalin Asia/Srednekolymsk Asia/Kamchatka Asia/Anadyr ' +
    'Asia/Almaty Asia/Qyzylorda Asia/Qostanay Asia/Aqtobe Asia/Aqtau Asia/Atyrau Asia/Oral Asia/Bishkek ' +
    'Asia/Tashkent Asia/Samarkand Asia/Dushanbe Asia/Ashgabat Asia/Yerevan Asia/Baku').split(' ');

  function browserLangs() {
    try {
      if (navigator.languages && navigator.languages.length) return Array.prototype.slice.call(navigator.languages);
      return [navigator.language || navigator.userLanguage || ''];
    } catch (e) { return []; }
  }

  // Первый язык из списка браузера, который мы умеем показывать (или который ближе к русскому);
  // если таких нет — часовой пояс; иначе английский как самый понятный для остальных стран
  function detect(langs, zone) {
    langs = langs || browserLangs();
    for (var i = 0; i < langs.length; i++) {
      var code = String(langs[i] || '').toLowerCase().split(/[-_]/)[0];
      if (code === 'en') return 'en';
      if (RU_LANGS.indexOf(code) >= 0) return 'ru';
    }
    if (zone === undefined) {
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { zone = ''; }
    }
    return RU_ZONES.indexOf(zone) >= 0 ? 'ru' : 'en';
  }

  // Сохранённая настройка: 'auto' | 'ru' | 'en'. До версии 2 язык сохранялся всегда, даже если его не выбирали:
  // считаем его выбранным вручную, только если он отличается от тогдашнего значения по умолчанию
  function pref() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem('twop_prefs') || 'null'); } catch (e) {}
    if (p && p.v >= 2) return p.lang === 'ru' || p.lang === 'en' ? p.lang : 'auto';
    var old = p && p.lang;
    if (!old) { try { old = localStorage.getItem('twop_lang'); } catch (e) {} }
    if (old !== 'ru' && old !== 'en') return 'auto';
    var oldDefault = /^en/i.test(navigator.language || '') ? 'en' : 'ru';
    return old === oldDefault ? 'auto' : old;
  }

  function current() {
    var p = pref();
    return p === 'auto' ? detect() : p;
  }

  window.TwopLang = { detect: detect, pref: pref, current: current };
  var l = current();
  document.documentElement.lang = l;
  document.documentElement.setAttribute('data-lang', l);
  // Страница на английском прячется до перевода (см. app.css); если скрипты приложения не загрузились — показываем как есть
  if (l === 'en') setTimeout(function () { document.documentElement.className += ' i18n'; }, 3000);
})();
