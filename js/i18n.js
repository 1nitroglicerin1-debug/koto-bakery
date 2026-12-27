/* ===========================================================================
   i18n.js — локализация «Кото-Пекарни» (ru / en / tr) под требования Яндекс Игр.
   Подключается ДО js/config.js, js/game.js, js/ui.js.

   API (window.I18N):
     t(key, params)   — перевод по ключу с подстановкой {name}
     setLang(lang)    — принудительно переключить язык ('ru'|'en'|'tr')
     getLang()        — текущий код языка
     applyDOM()       — обновить [data-i18n], [data-i18n-title], [data-i18n-aria],
                        <title> и <html lang>
     resolveInitial() — выбрать язык: ?lang= (только localhost) -> navigator.language
     normalizeLang()  — ru -> ru, tr -> tr, всё остальное -> en

   ВАЖНО: ключи localStorage, id генераторов, перков, локаций, достижений и
   предметов гардероба остаются языконезависимыми — сохранения не ломаются.
   =========================================================================== */

(function () {
  'use strict';

  var SUPPORTED = ['ru', 'en', 'tr'];
  var FALLBACK = 'en';

  /* ------------------------------------------------------------------ */
  /*  Ядро                                                              */
  /* ------------------------------------------------------------------ */

  var DICT = { ru: {}, en: {}, tr: {} };
  var currentLang = 'ru';

  function normalizeLang(raw) {
    if (!raw || typeof raw !== 'string') return FALLBACK;
    var code = raw.toLowerCase().replace('_', '-').split('-')[0];
    return SUPPORTED.indexOf(code) >= 0 ? code : FALLBACK;
  }

  function isLocalHost() {
    try {
      var host = location.hostname;
      return host === 'localhost' || host === '127.0.0.1' || host === '';
    } catch (e) {
      return false;
    }
  }

  function langFromQuery() {
    try {
      if (!isLocalHost()) return null;
      var m = /[?&]lang=(ru|en|tr)\b/i.exec(location.search || '');
      return m ? m[1].toLowerCase() : null;
    } catch (e) {
      return null;
    }
  }

  function resolveInitial() {
    var q = langFromQuery();
    if (q) return q;
    try {
      return normalizeLang(navigator.language || navigator.userLanguage || FALLBACK);
    } catch (e) {
      return FALLBACK;
    }
  }

  /* Подстановка {param} в строку */
  function interpolate(str, params) {
    if (!params) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, key) {
      return (params[key] !== undefined && params[key] !== null) ? String(params[key]) : m;
    });
  }

  var warned = {};

  /* Перевод по ключу: ru -> текущий -> en. Возвращает ключ, если строки нет. */
  function t(key, params) {
    if (key === undefined || key === null) return '';
    var raw = key;
    if (DICT[currentLang] && Object.prototype.hasOwnProperty.call(DICT[currentLang], raw)) {
      return interpolate(DICT[currentLang][raw], params);
    }
    if (DICT[FALLBACK] && Object.prototype.hasOwnProperty.call(DICT[FALLBACK], raw)) {
      return interpolate(DICT[FALLBACK][raw], params);
    }
    /* Патч 3.2: НИКАКОГО русского фолбэка в en/tr.
       Раньше при отсутствии ключа отдавался DICT.ru -> русский текст
       протекал в английский/турецкий интерфейс. Теперь:
       ru -> ru, иначе текущий язык -> en -> сам ключ. */
    if (currentLang === 'ru' && Object.prototype.hasOwnProperty.call(DICT.ru, raw)) {
      return interpolate(DICT.ru[raw], params);
    }
    if (!warned[raw]) {
      warned[raw] = true;
      /* тихо: не засоряем консоль на проде, но оставляем след для отладки */
      if (typeof console !== 'undefined' && console.debug) console.debug('[i18n] нет ключа:', raw);
    }
    return interpolate(raw, params);
  }

  function applyDOM() {
    try {
      document.documentElement.setAttribute('lang', currentLang);

      var i18nNodes = document.querySelectorAll('[data-i18n]');
      for (var i = 0; i < i18nNodes.length; i++) {
        var el = i18nNodes[i];
        el.textContent = t(el.getAttribute('data-i18n'));
      }

      var titleNodes = document.querySelectorAll('[data-i18n-title]');
      for (var j = 0; j < titleNodes.length; j++) {
        var tn = titleNodes[j];
        tn.setAttribute('title', t(tn.getAttribute('data-i18n-title')));
      }

      var ariaNodes = document.querySelectorAll('[data-i18n-aria]');
      for (var k = 0; k < ariaNodes.length; k++) {
        var an = ariaNodes[k];
        an.setAttribute('aria-label', t(an.getAttribute('data-i18n-aria')));
      }

      /* Патч 3.2: остальные атрибутные каналы */
      var phNodes = document.querySelectorAll('[data-i18n-placeholder]');
      for (var p = 0; p < phNodes.length; p++) {
        phNodes[p].setAttribute('placeholder', t(phNodes[p].getAttribute('data-i18n-placeholder')));
      }

      var altNodes = document.querySelectorAll('[data-i18n-alt]');
      for (var a2 = 0; a2 < altNodes.length; a2++) {
        altNodes[a2].setAttribute('alt', t(altNodes[a2].getAttribute('data-i18n-alt')));
      }

      /* data-i18n-html — для подписей, где нужен инлайн-SVG */
      var htmlNodes = document.querySelectorAll('[data-i18n-html]');
      for (var h = 0; h < htmlNodes.length; h++) {
        htmlNodes[h].innerHTML = t(htmlNodes[h].getAttribute('data-i18n-html'));
      }

      var titleKey = document.body ? document.body.getAttribute('data-i18n-doc-title') : null;
      document.title = t(titleKey || 'meta.title');

      /* Часть подписей в index.html — это значения по умолчанию; при смене языка
         их перерисовывают render-функции (I18N.applyDOM вызывается до них). */
    } catch (e) {}
  }

  var listeners = [];

  function setLang(lang) {
    var next = normalizeLang(lang);
    var changed = next !== currentLang;
    currentLang = next;
    applyDOM();
    if (changed) {
      for (var i = 0; i < listeners.length; i++) {
        try { listeners[i](currentLang); } catch (e) {}
      }
    }
    return currentLang;
  }

  function getLang() { return currentLang; }

  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  /* Регистрация словарей (вызывается из блоков ниже) */
  function extend(lang, obj) {
    if (!DICT[lang]) DICT[lang] = {};
    if (!obj) return;
    for (var k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) DICT[lang][k] = obj[k];
    }
  }

  /* ------------------------------------------------------------------ */
  /*  RU                                                                */
  /* ------------------------------------------------------------------ */

  extend('ru', {
    'meta.title': 'Кото-Пекарня: Мурчащий Батон',
    'common.on': 'ВКЛ',
    'common.off': 'ВЫКЛ',
    'common.max': 'МАКС',
    'common.lvl': 'ур.',
    'common.sec': 'сек',
    'common.min': 'мин',
    'common.hour': 'ч',
    'common.perSec': '/сек',
    'common.locked': 'ЛОК',
    'common.buy': 'Купить',
    'common.get': 'Получить',

    /* Шапка и валюты */
    'cur.stars': 'Звёзды Мишлен',
    'cur.fish': 'Золотые рыбки',
    'cur.yarn': 'Клубки пряжи',
    'header.rateInline': 'в сек',
    'header.sleepTag': '(Сон x2.5)',
    'btn.achievements': 'Достижения',
    'btn.settings': 'Настройки',
    'btn.wheel': 'Рулетка котика',

    /* Бусты и боковые кнопки */
    'boost.activate': 'Активировать',
    'boost.timelapseTitle': 'Мгновенный таймлапс (+2 часа выпечки за просмотр рекламы)',
    'boost.timelapseLabel': '+2ч',
    'boost.summonTitle': 'Призвать клад (Посылка / Золотая рыбка)',
    'boost.summonLabel': 'Клад',
    'boost.capToastBadge': 'Лимит множителя',
    'boost.capToastTitle': 'x2 уже накоплен на максимум вперёд',
    'boost.capToastReward': 'Потолок: {m} мин',
    'boost.adToastBadge': 'Множитель удвоен!',
    'boost.adToastTitle': 'Выпечка x2 активна ещё на 20 минут',
    'boost.adToastReward': 'Все доходы увеличены',
    'boost.timelapseToastBadge': 'Машина времени!',
    'boost.timelapseToastTitle': '+2 часа выпечки начислено!',
    'boost.fishToastBadge': 'Призыв улова!',
    'boost.fishToastTitle': 'Золотая рыбка выпрыгнула на экран!',
    'boost.fishToastReward': 'Ловите скорее!',
    'boost.boxToastBadge': 'Посылка шефа!',
    'boost.boxToastTitle': 'Срочная доставка прибыла!',
    'boost.boxToastReward': 'Стукните 3 раза!',
    'boost.adMock': 'Просмотр рекламы (Тестовый мок 1с)...',

    /* Главный экран */
    'fever.ariaIdle': 'Размять котика-пекаря',
    'fever.ariaCooldown': 'Шкала Лихорадки остывает: {s} с',
    'purr.label': 'Мур-комбо',
    'click.pawLabel': 'Лапка ур.',
    'menu.generators': 'Пекари',
    'menu.prestige': 'Филиал',
    'menu.shop': 'Лавка',
    'menu.wardrobe': 'Гардероб',
    'batch.1': 'x1',
    'batch.10': 'x10',
    'batch.milestone': 'Бонус',
    'batch.max': 'Макс',

    /* Настроения кота */
    /* Патч 3.2.13: пробел перед единицей времени. */
    'mood.sleep': 'Спит: Выпечка x2.5 ({s} с)',
    'mood.purr': 'Мурчит: Клик x1.5 ({s} с)',
    'mood.zoomies': 'Тыгыдык: Лихорадка x2 ({s} с)',
    'mood.pet': 'Гладь котика! {p}%',
    'mood.petDoneYarn': 'Довольный мур! +1 клубок',
    'mood.petDoneCookies': 'Довольный мур! +{n}',
    'sleepTag.text': '(Выпечка x2.5)',

    /* Криты */
    'crit.popup': '+{amount} КРИТ!',

    /* Генераторы */
    'gen.lapkolap': 'Лапколап',
    'gen.mur_pech': 'Мур-Печь',
    'gen.ponchik_master': 'Пончик-Мастер',
    'gen.kot_barista': 'Кот-Бариста',
    'gen.courier': 'Курьер',
    'gen.chef_murych': 'Шеф Мурыч',
    'gen.croissant_factory': 'Круассан-фабрика',
    'gen.brioche_lord': 'Бриошь-Лорд',
    'gen.molecular_chef': 'Молекулярный шеф',
    'gen.cyber_autoclave': 'Кибер-Пекарь 3000',
    'gen.nebular_baker': 'Небулярный пекарь',
    'gen.astral_portal': 'Портал пряностей',
    'gen.spike': 'СКОРОСТЬ!',
    'gen.maxProgress': '{lv}/200 (МАКС)',
    'gen.ratePreview': '0 → +{v}{u}',

    /* Локации */
    'loc.loc_0': 'Уютная кухня',
    'loc.loc_1': 'Городское кафе',
    'loc.loc_2': 'Королевский дворец',
    'loc.loc_3': 'Кондитерская Мишлен',
    'loc.loc_4': 'Кибер-Пекарня 2077',
    'loc.loc_5': 'Астральная Обсерватория',
    'locbonus.loc_0': 'Базовая выпечка',
    'locbonus.loc_1': '+100% выпечка / +5 к клику',
    'locbonus.loc_2': '+350% выпечка / +25 к клику',
    'locbonus.loc_3': '+1000% выпечка / +100 к клику',
    'locbonus.loc_4': '+2500% выпечка / +500 к клику',
    'locbonus.loc_5': '+7500% выпечка / +2000 к клику',

    /* Окрасы */
    'skin.default': 'Стандартный',
    'skin.pink': 'Розовый зефир',
    'skin.black': 'Дымчатый британец',
    'skin.ginger': 'Рыжий имбирь',
    'skin.blue': 'Мятно-голубой',
    'skin.green': 'Фисташковый чай',
    'wardrobe.skinLabel': 'Окрас:',
    'wardrobe.tabHead': 'Головные уборы',
    'wardrobe.tabNeck': 'Шея и аксессуары',
    'wardrobe.btnEquip': 'Надеть',
    'wardrobe.btnUnequip': 'Снять ✕',
    'wardrobe.btnDefault': 'По умолчанию ✓',
    'wardrobe.btnStageLocked': 'Локация {n}',
    'wardrobe.toastBadge': 'Гардероб шефа!',
    'wardrobe.toastTitle': 'Открыто: {name}!',
    'wardrobe.toastReward': '{bonus} активен!',

    /* Гардероб: предметы */
    'item.chef_hat_1.name': 'Поварской колпачок',
    'item.chef_hat_1.bonus': 'Базовый',
    'item.chef_hat_1.desc': 'Уютная шапочка из плотной ткани для выпечки булочек',
    'item.chef_hat_2.name': 'Высокий колпак шефа',
    'item.chef_hat_2.bonus': '+3% к доходу',
    'item.chef_hat_2.desc': 'Классический высокий шефский колпак со строгими складками',
    'item.beret_royal.name': 'Бордовый берет с пером',
    'item.beret_royal.bonus': '+4% ко всем доходам',
    'item.beret_royal.desc': 'Церемониальный берет шеф-мастера с золотой брошью и пушистым пером',
    'item.gold_crown.name': 'Корона Мишлен',
    'item.gold_crown.bonus': '+6% ко всем доходам',
    'item.gold_crown.desc': 'Сверкающая золотая тиара с тремя рубинами высшей кондитерской пробы',
    'item.cyber_visor.name': 'Кибер-визор 2077',
    'item.cyber_visor.bonus': '+8% к силе клика',
    'item.cyber_visor.desc': 'Неоновый голографический дисплей с проекцией прицела и данных выпечки',
    'item.astral_halo.name': 'Астральный нимб',
    'item.astral_halo.bonus': '+10% ко всем доходам',
    'item.astral_halo.desc': 'Пульсирующее кольцо космической энергии с парящими вокруг звездами',
    'item.glasses_cool.name': 'Крутые очки',
    'item.glasses_cool.bonus': '+5% к клику',
    'item.glasses_cool.desc': 'Глянцевые черные очки с красивыми белыми бликами',
    'item.red_bow.name': 'Красный бантик',
    'item.red_bow.bonus': '+2 сек Лихорадки',
    'item.red_bow.desc': 'Яркий и объёмный красный бант у левого ушка котика',
    'item.flower_wreath.name': 'Венок из сакуры',
    'item.flower_wreath.bonus': '+3% к доходу',
    'item.flower_wreath.desc': 'Пышный веночек из нежных розовых цветков с листочками',
    'item.devil_horns.name': 'Озорной чертёнок',
    'item.devil_horns.bonus': '+10% к улову рыбки',
    'item.devil_horns.desc': 'Симпатичные рубиновые рожки на лобике и хвостик со стрелочкой',
    'item.love_hearts.name': 'Парящие сердечки',
    'item.love_hearts.bonus': '+5% к Лихорадке',
    'item.love_hearts.desc': 'Три нежных парящих сердечка вокруг довольного котика',
    'item.magic_tophat.name': 'Цилиндр фокусника',
    'item.magic_tophat.bonus': '+5% ко всем доходам',
    'item.magic_tophat.desc': 'Шелковый вечерний цилиндр с фиолетовой лентой и золотой пряжкой',
    'item.neck_none.name': 'Без украшений',
    'item.neck_none.bonus': 'По умолчанию',
    'item.neck_none.desc': 'Оставить животик и подбородок котика свободными',
    'item.red_bowtie.name': 'Шейная бабочка',
    'item.red_bowtie.bonus': '+3% к клику',
    'item.red_bowtie.desc': 'Элегантная красная бабочка с золотым зажимом на пузике',
    'item.gold_medal.name': 'Золотой орден шефа',
    'item.gold_medal.bonus': '+15% к улову рыбки',
    'item.gold_medal.desc': 'Приколотый золотой орден с кошачьей лапкой на груди',
    'item.ruby_collar.name': 'Рубиновый ошейник',
    'item.ruby_collar.bonus': '+10% к выпечке',
    'item.ruby_collar.desc': 'Красный бархатный ошейник с рубиновым камнем в золотой оправе',
    'item.neon_choker.name': 'Неоновый чокер',
    'item.neon_choker.bonus': '+8% к силе клика',
    'item.neon_choker.desc': 'Светящийся ободок с неоновыми вставками в стиле киберпанк',
    'item.star_pendant.name': 'Звёздный кулон',
    'item.star_pendant.bonus': '+12% ко всем доходам',
    'item.star_pendant.desc': 'Кулон в форме сияющей звезды на тонкой цепочке',
    'item.bell_collar.name': 'Ошейник с бубенцом',
    'item.bell_collar.bonus': '+5% к улову рыбки',
    'item.bell_collar.desc': 'Мягкий ошейник с золотым бубенцом, который слышно издалека',
    'item.knit_scarf.name': 'Вязаный шарфик',
    'item.knit_scarf.bonus': '+4% к выпечке',
    'item.knit_scarf.desc': 'Тёплый полосатый шарфик, связанный заботливыми лапками',
    'item.barista_bowtie.name': 'Бабочка бариста',
    'item.barista_bowtie.bonus': '+15% времени контрактов',
    'item.barista_bowtie.desc': 'Строгая бабочка в кофейных тонах для срочных заказов',
    'item.neon_collar.name': 'Радужный ошейник',
    'item.neon_collar.bonus': 'x2 награда за радужные пузыри',
    'item.neon_collar.desc': 'Светящийся ошейник цвета радужной глазури',

    /* Престиж */
    'prestige.branchNew': 'Новый филиал:',
    'prestige.branchMax': 'Максимальный филиал',
    'prestige.badgeMult': '+{p}% выпечка / +{c} к клику',
    'prestige.progressNext': 'След. филиал: {a} / {b} ({p}%)',
    'prestige.progressMax': 'Филиал максимального уровня',
    'prestige.tickMax': 'Максимальный филиал',
    'prestige.btnOpen': 'Открыть «{name}» (+{n} Звёзд)',
    'prestige.btnRun': 'Новый забег (+{n} Звёзд)',
    'prestige.btnRepeat': 'Повторный переезд (+{n} Звёзд)',
    'prestige.needMore': 'До переезда:',
    'prestige.tutTitle': 'Новый филиал пекарни!',
    'prestige.tutText': 'Переезд сбрасывает текущих нанятых пекарей, но награждает постоянными Звёздами Мишлен. Каждая звезда навсегда увеличивает базовый клик на +1 и повышает пассивный доход пекарни на +25%!',
    'prestige.tutOk': 'Понятно!',
    'prestige.new1Title': 'Новый филиал: Городское кафе!',
    'prestige.new1Text': 'Поздравляем! Ваша пекарня вышла на городской уровень! Котику открылись высокий колпак шефа и шейная бабочка, а также начислено +5 зелёных клубков пряжи!',
    'prestige.new1Btn': 'Великолепно!',
    'prestige.new2Title': 'Новый филиал: Королевский дворец!',
    'prestige.new2Text': 'Триумф кондитерского искусства! На груди засиял золотой орден мастера с лапкой, открылся бархатный берет с пером и получено +10 зелёных клубков пряжи!',
    'prestige.new2Btn': 'Вперёд к новым вершинам!',

    /* Перки */
    'perk.start_van': 'Стартовый фургон',
    'perk.start_van.desc': 'Дает +2 Лапколапа сразу после переезда за каждый уровень',
    'perk.strong_paws': 'Крепкие лапки',
    'perk.strong_paws.desc': '+25% к силе клика за каждый уровень (до +250%, макс. 10 ур.)',
    'perk.cat_sleep': 'Кошачий сон',
    'perk.cat_sleep.desc': 'Увеличивает максимальный сон без вас: 4ч → 6ч → 8ч → 12ч → 16ч',
    'perk.bulk_buy': 'Оптовая закупка',
    'perk.bulk_buy.desc': 'Постоянная скидка -1% на всех пекарей (до -10%)',
    'perk.generous_inspector': 'Щедрый инспектор',
    'perk.generous_inspector.desc': 'Снижает порог выпечки для филиалов на 4% за уровень (до -40%)',
    'perk.auto_baker': 'Авто-булочник',
    'perk.auto_baker.desc': 'Автоклик по коту 2 раза/сек за уровень (до 10/сек). Не копит шкалу Лихорадки и не наносит криты',
    'perk.crit_crust': 'Хрустящий крит',
    'perk.crit_crust.desc': '+3% за уровень шанс критического клика x5',
    'perk.fish_magnet': 'Рыбный магнит',
    'perk.fish_magnet.desc': 'Рыбки летят на 25% медленнее и появляются чаще',
    'perk.paw_memory': 'Память лапок',
    'perk.paw_memory.desc': 'Сохраняет 5% за уровень от прокачки клика после переезда',

    /* Лавка */
    'shop.tutTitle': 'Лавка редкостей!',
    'shop.tutText': 'Здесь можно обменять пойманные золотые рыбки на постоянные улучшения скорости Лихорадки, силы клика и помощи верных пекарей!',
    'shop.tutOk': 'Замечательно!',
    'shop.catnip.name': 'Кошачья мята',
    'shop.catnip.desc': '+25% к скорости Лихорадки',
    'shop.pin.name': 'Золотая скалка',
    'shop.pin.desc': '+15% к клику и синергии',
    'shop.sauce.name': 'Сливочный соус',
    'shop.sauce.desc': '+15% к выпечке пекарей',
    'shop.bell.name': 'Кошачий колокольчик',
    'shop.bell.desc': 'Рыбка прилетает на 3 сек чаще',
    'shop.jar.name': 'Золотая банка',
    'shop.jar.desc': '+2 сек к Лихорадке ({s}с)',
    'shop.meteor.name': 'Метеоритная мука',
    'shop.meteor.desc': '+30% к общему доходу пекарни',

    /* Гардероб-туториал */
    'wardrobe.tutTitle': 'Гардероб шефа!',
    'wardrobe.tutText': 'Здесь за зелёные клубки пряжи можно примерить стильные головные уборы и шейные украшения. Все бонусы действуют навсегда за сам факт открытия, так что наряжайте котика в своё удовольствие!',
    'wardrobe.tutOk': 'Какая красота!',

    /* Достижения */
    'ach.title': 'Книга достижений',
    'ach.tabAch': 'Достижения',
    'ach.tabPassport': 'Паспорт пекарни',
    'ach.progress': 'Открыто {done} из {total} достижений',
    'ach.done': '✓ Выполнено',
    'ach.toastBadge': 'Новое достижение!',
    'ach.click_warmup.title': 'Разминка лапок',
    'ach.click_warmup.desc': 'Сделайте первые 100 нажатий по тесту',
    'ach.click_master.title': 'Мастер-разминатель',
    'ach.click_master.desc': 'Сделайте 1 000 нажатий по тесту',
    'ach.first_batch.title': 'Первая свежая выпечка',
    'ach.first_batch.desc': 'Заработайте суммарно 10 000 печенек',
    'ach.cookie_millionaire.title': 'Печеньковый миллионер',
    'ach.cookie_millionaire.desc': 'Напеките 1 000 000 печенек за всё время',
    'ach.bakery_empire.title': 'Сдобная империя',
    'ach.bakery_empire.desc': 'Преодолейте планку в 100 000 000 выпечки',
    'ach.lapkolap_brigade.title': 'Кошачья бригада',
    'ach.lapkolap_brigade.desc': 'Наймите 25 поварят Лапколапов',
    'ach.hire_chef_murych.title': 'Звездный шеф на кухне',
    'ach.hire_chef_murych.desc': 'Наймите легендарного Шефа Мурыча',
    'ach.automated_bakery.title': 'Полный штат',
    'ach.automated_bakery.desc': 'Наймите хотя бы по 1 пекарю каждого типа',
    'ach.first_relocation.title': 'Новый филиал',
    'ach.first_relocation.desc': 'Совершите свой первый переезд в новый филиал',
    'ach.fish_collector.title': 'Рыбный коллекционер',
    'ach.fish_collector.desc': 'Поймайте 20 золотых рыбок',
    'ach.wardrobe_fan.title': 'Модник пекарни',
    'ach.wardrobe_fan.desc': 'Купите 5 любых предметов в Гардеробе',
    'ach.fever_veteran.title': 'Лихорадочный пекарь',
    'ach.fever_veteran.desc': 'Активируйте Лихорадку выпечки 10 раз',
    'ach.box_opener.title': 'Открыватель сюрпризов',
    'ach.box_opener.desc': 'Откройте 30 посылок-сюрпризов',
    'ach.cookie_billionaire.title': 'Печеньковый миллиардер',
    'ach.cookie_billionaire.desc': 'Напеките 1 000 000 000 печенек за всё время',
    'ach.speed_demon.title': 'Скоростной заквас',
    'ach.speed_demon.desc': 'Наберите пассивный доход свыше 50 000 в секунду',

    /* Паспорт */
    'pass.time': 'Время в игре',
    'pass.totalBaked': 'Всего испечено',
    'pass.totalClicks': 'Всего кликов',
    'pass.fishCaught': 'Поймано рыбок',
    'pass.boxesOpened': 'Открыто посылок',
    'pass.relocations': 'Переездов (престиж)',
    'pass.clickPower': 'Сила клика',
    'pass.clickPowerValue': '{n} за клик',
    'pass.passive': 'Пассивный доход',
    'pass.critChance': 'Шанс крита',
    'pass.timeHours': '{h} ч {m} мин',
    'pass.timeMinutes': '{m} мин {s} с',
    'pass.timeSeconds': '{s} с',

    /* Рулетка */
    'wheel.title': 'Рулетка котика',
    'wheel.close': 'Закрыть',
    'wheel.subtitle': 'Крутите барабан и получайте супер-бонусы для кухни!',
    'wheel.spinFree': 'Крутить бесплатно',
    'wheel.spinAd': 'Крутить за рекламу',
    'wheel.s1': '+1 Рыбка',
    'wheel.s2': '300с выпечки',
    'wheel.s3': '+2 Клубка',
    'wheel.s4': 'Сахар x3 (30с)',
    'wheel.s5': '+3 Рыбки',
    'wheel.s6': '600с выпечки',
    'wheel.s7': '+4 Клубка',
    'wheel.s8': '+1 Звезда',
    'wheel.prizeTitle': 'Приз Колеса фортуны!',
    'wheel.fishDesc': 'Стрелка указала на золотую чешуйку для редких артефактов Лавки!',
    'wheel.fishAmount': '+{n} Золотая рыбка',
    'wheel.yarnDesc': 'Уютные изумрудные клубки пряжи для стильных нарядов и шапочек шефа!',
    'wheel.yarnAmount': '+{n} Клубка пряжи',
    'wheel.starTitle': 'Королевский джекпот!',
    'wheel.starDesc': 'Невероятная удача! Колесо подарило редчайшую постоянную Звезду Мишлен!',
    'wheel.starAmount': '+{n} Звезда Мишлен',
    'wheel.sugarTitle': 'Сахарный раж!',
    'wheel.sugarDesc': 'Колоссальный взрыв энергии! Доход всех пекарей увеличен в 3 раза на 30 секунд!',
    'wheel.sugarAmount': 'Выпечка x3 на 30 секунд!',
    'wheel.cookiesDesc': 'Горячий куш выпечки прямиком из жарочных печей за целых {n} секунд дохода!',
    'wheel.cookiesAmount': '+{n} печенек',

    /* Посылка / рыбка */
    'box.title': 'Посылка от шефа!',
    'box.claim': 'Забрать награду!',
    'box.cashTitle': 'Куш пекарни!',
    'box.cashDesc': 'В коробке оказался отборный запас муки высшего сорта от шефа!',
    'box.cashAmount': '+{n} печенек',
    'box.yarnTitle': 'Пряжа для шефа!',
    'box.yarnDesc': 'Мягкие клубки изумрудной пряжи для новых нарядов и головных уборов!',
    'box.yarnAmount': '+{n} клубка',
    'box.sugarTitle': 'Сахарный раж!',
    'box.sugarDesc': 'Кондитеры поймали кулинарный экстаз! Выпечка всей пекарни увеличена в 3 раза на 20 секунд!',
    'box.sugarAmount': 'Выпечка x3 на 20 секунд!',
    'box.fishTitle': 'Редкий улов!',
    'box.fishDesc': 'На самом дне коробки поблескивает драгоценная золотая рыбка для Лавки редкостей!',
    'box.fishAmount': '+1 Золотая рыбка',
    'fish.caughtTitle': 'Золотая добыча!',
    'fish.caughtDesc': 'Редкая чешуйчатая красавица попалась в лапки!',
    'fish.caughtAmount': '+1 Золотая рыбка',
    'bubble.toastBadge': 'Радужная магия!',
    'bubble.toastTitle': 'Все пузыри лопнуты!',

    /* Срочные контракты */
    'order.diffEasy': 'Легкий заказ',
    'order.diffMedium': 'Особый заказ',
    'order.diffHard': 'Королевский челлендж',
    'order.title': 'Срочный контракт!',
    'order.goal': 'Разгоните кухню до целевой скорости выпечки, докупая пекарей и прокачки:',
    'order.now': 'Сейчас:',
    'order.need': 'Нужно:',
    'order.timeLeft': 'Осталось времени:',
    'order.rewardHeader': 'Награда при выполнении:',
    'order.rewardCookies': '+{n} печенек',
    'order.rewardBuff': 'Выпечка х{m} на {d}с',
    'order.rewardFish': '+{n} Золотая рыбка',
    'order.accept': 'Принять вызов!',
    'order.closedTitle': 'Контракт закрыт!',
    'order.closedText': 'Отличный разгон кухни! Ваша заслуженная выплата:',
    'order.closedBuff': 'Выпечка х{m} на {d}с!',
    'order.closedFish': 'Золотая рыбка',
    'order.claim': 'Забрать награду!',

    /* Офлайн-сон */
    'offline.title': 'Котики пекли без вас!',
    'offline.timePrefix': 'Вас не было:',
    'offline.bonus': 'БОНУС',
    'offline.adBadge': 'РЕКЛАМА',
    'offline.claimDouble': 'Забрать удвоенную выпечку',
    'offline.claimBase': 'Забрать просто так',
    'ad.unavailableBadge': 'Реклама недоступна',
    'ad.unavailableTitle': 'Не удалось показать ролик',
    'ad.unavailableReward': 'Проверьте соединение или отключите блокировщик',
    'ad.notCompletedBadge': 'Ролик не досмотрен',
    'ad.notCompletedTitle': 'Награда не начислена',
    'ad.notCompletedReward': 'Смотрите рекламу до конца',

    /* Справка по валютам */
    'curguide.title': 'Валюты пекарни',
    'curguide.starsDesc': 'Выдаются за открытие новых филиалов пекарни во вкладке «Филиал». Постоянно увеличивают силу лапки и выпечку всех поваров.',
    'curguide.fishDesc': 'Ловите пролетающих рыбок над пекарней и закрывайте срочные контракты. Тратятся в «Лавке» на редкие артефакты.',
    'curguide.yarnDesc': 'Добываются поглаживанием котика, из посылок-сюрпризов и лопанием радужных пузырей. Открывают наряды в «Гардеробе».',

    /* Настройки */
    'settings.title': 'Настройки пекарни',
    'settings.sfx': 'Звуковые эффекты',
    'settings.music': 'Фоновая музыка',
    'settings.fullscreen': 'Полный экран',
    'settings.resetWarn': 'Сброс очистит всю выпечку, нанятых пекарей и гардероб!',
    'settings.resetBtn': 'Сбросить весь прогресс (Сброс игры)',
    'settings.resetConfirmTitle': 'Точно сбросить?',
    'settings.resetConfirmYes': 'ДА, ОЧИСТИТЬ ВСЁ',
    'settings.resetCancel': 'Отмена',

    /* Единицы времени */
    'unit.h': 'ч',
    'unit.m': 'мин',
    'unit.s': 'с',

    /* Суффиксы больших чисел (formatNumber) */
    'num.s0': '',
    'num.s1': ' тыс.',
    'num.s2': ' млн.',
    'num.s3': ' млрд.',
    'num.s4': ' трлн.',
    'num.s5': ' квдр.',
    'num.s6': ' квнт.',
    'num.unitH': 'ч',
    'num.unitMin': 'мин',
    'num.unitSec': 'сек',
    'unit.thousands': 'тыс',
    'unit.millions': 'млн',
    'unit.billions': 'млрд',
    'fever.ariaIdle': 'Размять котика-пекаря',
    'fever.ariaCooldown': 'Шкала Лихорадки остывает: {s} с',

    /* Патч 3.1: ключи, у которых раньше не было перевода (показывался ru-фолбэк) */
    'common.maxUpper': 'МАКС',
    'common.secShort': 'с',
    'game.critSuffix': 'КРИТ!',
    'purr.ultraLabel': 'Ультра-Выпечка',
    'purr.ultraToastBadge': 'Ультра-Выпечка!',
    'purr.ultraToastTitle': 'Клик x2 на 10 секунд!',
    'purr.ultraToastReward': 'Мур-комбо заполнено',
    'fish.escapeTitle': 'Рыбка выскользнула!',
    'fish.escapeDesc': 'Рыбка вильнула хвостом и уплыла, но обронила в воду клубок!',
    'fish.escapeAmount': '+{n} Клубок',
    'fish.lostTitle': 'Рыбка сорвалась!',
    'fish.lostDesc': 'Она уплыла в глубину, но подняла со дна корзинку свежей выпечки!'
  });

  /* ------------------------------------------------------------------ */
  /*  Публичный экспорт (словари en/tr дописываются ниже)               */
  /* ------------------------------------------------------------------ */

  currentLang = resolveInitial();

  /* Есть ли ключ в активном языке.
     Патч 3.2: проверяем ТОЛЬКО текущий язык и en-фолбэк. Раньше сюда
     подмешивался DICT.ru — из-за этого attachI18n в config.js считал
     ключ существующим, t() возвращал сам ключ, и в UI лезли 'item.x.name'. */
  function has(key) {
    if (!key) return false;
    if (DICT[currentLang] && Object.prototype.hasOwnProperty.call(DICT[currentLang], key)) return true;
    if (currentLang !== 'ru' && DICT[FALLBACK] && Object.prototype.hasOwnProperty.call(DICT[FALLBACK], key)) return true;
    return false;
  }

  window.I18N = {
    t: t,
    has: has,
    setLang: setLang,
    getLang: getLang,
    applyDOM: applyDOM,
    onChange: onChange,
    resolveInitial: resolveInitial,
    normalizeLang: normalizeLang,
    extend: extend,
    dict: DICT,
    SUPPORTED_LANGS: SUPPORTED
  };
})();

/* ===========================================================================
   EN — English dictionary
   =========================================================================== */
(function () {
  'use strict';
  if (!window.I18N) return;

  window.I18N.extend('en', {
    'meta.title': 'Koto Bakery: Purring Loaf',

    'common.on': 'ON',
    'common.off': 'OFF',
    'common.max': 'MAX',
    'common.lvl': 'Lv.',
    'common.sec': 's',
    'common.min': 'min',
    'common.hour': 'h',
    'common.perSec': '/s',
    'common.locked': 'LOCK',
    'common.buy': 'Buy',
    'common.get': 'Get',

    'cur.stars': 'Michelin Stars',
    'cur.fish': 'Golden Fish',
    'cur.yarn': 'Yarn Balls',
    'header.rateInline': '/s',
    'header.sleepTag': '(Sleep x2.5)',
    'btn.achievements': 'Achievements',
    'btn.settings': 'Settings',
    'btn.wheel': 'Cat Wheel',

    'boost.activate': 'Activate',
    'boost.timelapseTitle': 'Instant timelapse (+2 hours of baking for watching an ad)',
    'boost.timelapseLabel': '+2h',
    'boost.summonTitle': 'Summon treasure (Parcel / Golden Fish)',
    'boost.summonLabel': 'Loot',
    'boost.capToastBadge': 'Multiplier limit',
    'boost.capToastTitle': 'x2 is already stacked to the maximum',
    'boost.capToastReward': 'Cap: {m} min',
    'boost.adToastBadge': 'Multiplier doubled!',
    'boost.adToastTitle': 'Baking x2 is active for 20 more minutes',
    'boost.adToastReward': 'All income increased',
    'boost.timelapseToastBadge': 'Time machine!',
    'boost.timelapseToastTitle': '+2 hours of baking credited!',
    'boost.fishToastBadge': 'Catch summoned!',
    'boost.fishToastTitle': 'A Golden Fish jumped onto the screen!',
    'boost.fishToastReward': 'Catch it fast!',
    'boost.boxToastBadge': 'Chef parcel!',
    'boost.boxToastTitle': 'Express delivery has arrived!',
    'boost.boxToastReward': 'Tap it 3 times!',
    'boost.adMock': 'Watching ad (local mock 1s)...',

    'fever.ariaIdle': 'Pound the baker cat',
    'fever.ariaCooldown': 'Fever gauge is cooling down: {s} s',
    'purr.label': 'Purr Combo',
    'click.pawLabel': 'Paw Lv.',
    'menu.generators': 'Bakers',
    'menu.prestige': 'Branch',
    'menu.shop': 'Shop',
    'menu.wardrobe': 'Wardrobe',
    'batch.1': 'x1',
    'batch.10': 'x10',
    'batch.milestone': 'Bonus',
    'batch.max': 'Max',

    'mood.sleep': 'Sleeping: Baking x2.5 ({s} s)',
    'mood.purr': 'Purring: Click x1.5 ({s} s)',
    'mood.zoomies': 'Zoomies: Fever x2 ({s} s)',
    'mood.pet': 'Pet the cat! {p}%',
    'mood.petDoneYarn': 'Happy purr! +1 yarn ball',
    'mood.petDoneCookies': 'Happy purr! +{n}',
    'sleepTag.text': '(Baking x2.5)',

    'crit.popup': '+{amount} CRIT!',

    'gen.lapkolap': 'Pawclap',
    'gen.mur_pech': 'Purr-Oven',
    'gen.ponchik_master': 'Donut Master',
    'gen.kot_barista': 'Cat Barista',
    'gen.courier': 'Courier',
    'gen.chef_murych': 'Chef Murych',
    'gen.croissant_factory': 'Croissant Factory',
    'gen.brioche_lord': 'Brioche Lord',
    'gen.molecular_chef': 'Molecular Chef',
    'gen.cyber_autoclave': 'Cyber Baker 3000',
    'gen.nebular_baker': 'Nebular Baker',
    'gen.astral_portal': 'Spice Portal',
    'gen.spike': 'SPEED!',
    'gen.maxProgress': '{lv}/200 (MAX)',
    'gen.ratePreview': '0 → +{v}{u}',

    'loc.loc_0': 'Cozy Kitchen',
    'loc.loc_1': 'City Cafe',
    'loc.loc_2': 'Royal Palace',
    'loc.loc_3': 'Michelin Patisserie',
    'loc.loc_4': 'Cyber Bakery 2077',
    'loc.loc_5': 'Astral Observatory',
    'locbonus.loc_0': 'Basic baking',
    'locbonus.loc_1': '+100% baking / +5 click',
    'locbonus.loc_2': '+350% baking / +25 click',
    'locbonus.loc_3': '+1000% baking / +100 click',
    'locbonus.loc_4': '+2500% baking / +500 click',
    'locbonus.loc_5': '+7500% baking / +2000 click',

    'skin.default': 'Classic',
    'skin.pink': 'Pink Marshmallow',
    'skin.black': 'Smoky British',
    'skin.ginger': 'Ginger Spice',
    'skin.blue': 'Mint Blue',
    'skin.green': 'Pistachio Tea',
    'wardrobe.skinLabel': 'Color:',
    'wardrobe.tabHead': 'Headwear',
    'wardrobe.tabNeck': 'Neck & Accessories',
    'wardrobe.btnEquip': 'Equip',
    'wardrobe.btnUnequip': 'Remove ✕',
    'wardrobe.btnDefault': 'Default ✓',
    'wardrobe.btnStageLocked': 'Location {n}',
    'wardrobe.toastBadge': "Chef's Wardrobe!",
    'wardrobe.toastTitle': 'Unlocked: {name}!',
    'wardrobe.toastReward': '{bonus} active!',

    'item.chef_hat_1.name': 'Chef Cap',
    'item.chef_hat_1.bonus': 'Basic',
    'item.chef_hat_1.desc': 'A cozy thick-cloth cap for baking buns',
    'item.chef_hat_2.name': 'Tall Chef Hat',
    'item.chef_hat_2.bonus': '+3% income',
    'item.chef_hat_2.desc': 'A classic tall chef hat with crisp pleats',
    'item.beret_royal.name': 'Burgundy Beret with Feather',
    'item.beret_royal.bonus': '+4% to all income',
    'item.beret_royal.desc': 'A ceremonial master-chef beret with a gold brooch and a fluffy feather',
    'item.gold_crown.name': 'Michelin Crown',
    'item.gold_crown.bonus': '+6% to all income',
    'item.gold_crown.desc': 'A sparkling gold tiara with three rubies of the highest pastry grade',
    'item.cyber_visor.name': 'Cyber Visor 2077',
    'item.cyber_visor.bonus': '+8% click power',
    'item.cyber_visor.desc': 'A neon holographic display projecting a reticle and baking data',
    'item.astral_halo.name': 'Astral Halo',
    'item.astral_halo.bonus': '+10% to all income',
    'item.astral_halo.desc': 'A pulsing ring of cosmic energy with stars floating around it',
    'item.glasses_cool.name': 'Cool Shades',
    'item.glasses_cool.bonus': '+5% click',
    'item.glasses_cool.desc': 'Glossy black glasses with sharp white highlights',
    'item.red_bow.name': 'Red Bow',
    'item.red_bow.bonus': '+2 sec of Fever',
    'item.red_bow.desc': 'A bright, voluminous red bow by the cat’s left ear',
    'item.flower_wreath.name': 'Sakura Wreath',
    'item.flower_wreath.bonus': '+3% income',
    'item.flower_wreath.desc': 'A lush little wreath of soft pink blossoms and leaves',
    'item.devil_horns.name': 'Playful Imp',
    'item.devil_horns.bonus': '+10% fish catch',
    'item.devil_horns.desc': 'Cute ruby horns on the forehead and a little arrow tail',
    'item.love_hearts.name': 'Floating Hearts',
    'item.love_hearts.bonus': '+5% Fever',
    'item.love_hearts.desc': 'Three gentle hearts floating around the happy cat',
    'item.magic_tophat.name': 'Magician Top Hat',
    'item.magic_tophat.bonus': '+5% to all income',
    'item.magic_tophat.desc': 'A silk evening top hat with a purple band and a gold buckle',
    'item.neck_none.name': 'No Accessories',
    'item.neck_none.bonus': 'Default',
    'item.neck_none.desc': 'Keep the cat’s belly and chin clear',
    'item.red_bowtie.name': 'Neck Bow Tie',
    'item.red_bowtie.bonus': '+3% click',
    'item.red_bowtie.desc': 'An elegant red bow tie with a gold clasp on the belly',
    'item.gold_medal.name': 'Chef Gold Medal',
    'item.gold_medal.bonus': '+15% fish catch',
    'item.gold_medal.desc': 'A pinned gold medal with a cat paw on the chest',
    'item.ruby_collar.name': 'Ruby Collar',
    'item.ruby_collar.bonus': '+10% baking',
    'item.ruby_collar.desc': 'A red velvet collar with a ruby stone in a gold setting',
    'item.neon_choker.name': 'Neon Choker',
    'item.neon_choker.bonus': '+8% click power',
    'item.neon_choker.desc': 'A glowing cyberpunk band with neon inlays',
    'item.star_pendant.name': 'Star Pendant',
    'item.star_pendant.bonus': '+12% to all income',
    'item.star_pendant.desc': 'A shining star pendant on a thin chain',
    'item.bell_collar.name': 'Bell Collar',
    'item.bell_collar.bonus': '+5% fish catch',
    'item.bell_collar.desc': 'A soft collar with a gold bell you can hear from afar',
    'item.knit_scarf.name': 'Knitted Scarf',
    'item.knit_scarf.bonus': '+4% baking',
    'item.knit_scarf.desc': 'A warm striped scarf knitted by caring paws',
    'item.barista_bowtie.name': 'Barista Bow Tie',
    'item.barista_bowtie.bonus': '+15% contract time',
    'item.barista_bowtie.desc': 'A neat coffee-toned bow tie for urgent orders',
    'item.neon_collar.name': 'Rainbow Collar',
    'item.neon_collar.bonus': 'x2 reward for rainbow bubbles',
    'item.neon_collar.desc': 'A glowing collar the color of rainbow glaze',

    'prestige.branchNew': 'New branch:',
    'prestige.branchMax': 'Max level branch',
    'prestige.badgeMult': '+{p}% baking / +{c} click',
    'prestige.progressNext': 'Next branch: {a} / {b} ({p}%)',
    'prestige.progressMax': 'Max level branch',
    'prestige.tickMax': 'Max level branch',
    'prestige.btnOpen': 'Open “{name}” (+{n} Stars)',
    'prestige.btnRun': 'New run (+{n} Stars)',
    'prestige.btnRepeat': 'Repeat move (+{n} Stars)',
    'prestige.needMore': 'To move:',
    'prestige.tutTitle': 'A new bakery branch!',
    'prestige.tutText': 'Moving resets your hired bakers, but rewards you with permanent Michelin Stars. Each star permanently adds +1 to base click and raises bakery passive income by +25%!',
    'prestige.tutOk': 'Got it!',
    'prestige.new1Title': 'New branch: City Cafe!',
    'prestige.new1Text': 'Congratulations! Your bakery reached the city level! The cat unlocked a tall chef hat and a neck bow tie, plus you got +5 green yarn balls!',
    'prestige.new1Btn': 'Awesome!',
    'prestige.new2Title': 'New branch: Royal Palace!',
    'prestige.new2Text': 'Triumph of pastry art! A gold master medal with a paw gleams on the chest, a velvet beret with a feather is unlocked, and you got +10 green yarn balls!',
    'prestige.new2Btn': 'On to new heights!',

    'perk.start_van': 'Starter Van',
    'perk.start_van.desc': 'Gives +2 Pawclaps right after moving, per level',
    'perk.strong_paws': 'Strong Paws',
    'perk.strong_paws.desc': '+25% click power per level (up to +250%, max Lv. 10)',
    'perk.cat_sleep': 'Cat Nap',
    'perk.cat_sleep.desc': 'Increases max offline sleep: 4h → 6h → 8h → 12h → 16h',
    'perk.bulk_buy': 'Bulk Purchase',
    'perk.bulk_buy.desc': 'Permanent -1% discount on all bakers (up to -10%)',
    'perk.generous_inspector': 'Generous Inspector',
    'perk.generous_inspector.desc': 'Lowers the baking threshold for branches by 4% per level (up to -40%)',
    'perk.auto_baker': 'Auto Baker',
    'perk.auto_baker.desc': 'Auto-click on the cat 2 times/s per level (up to 10/s). Does not charge the Fever gauge and never crits',
    'perk.crit_crust': 'Crispy Crit',
    'perk.crit_crust.desc': '+3% crit chance per level (crit multiplier x5)',
    'perk.fish_magnet': 'Fish Magnet',
    'perk.fish_magnet.desc': 'Fish fly 25% slower and appear more often',
    'perk.paw_memory': 'Paw Memory',
    'perk.paw_memory.desc': 'Keeps 5% of click upgrades after moving, per level',

    'shop.tutTitle': "Rarities Shop!",
    'shop.tutText': 'Here you can trade caught golden fish for permanent upgrades to Fever speed, click power and help from loyal bakers!',
    'shop.tutOk': 'Great!',
    'shop.catnip.name': 'Catnip',
    'shop.catnip.desc': '+25% Fever speed',
    'shop.pin.name': 'Golden Rolling Pin',
    'shop.pin.desc': '+15% click and synergy',
    'shop.sauce.name': 'Cream Sauce',
    'shop.sauce.desc': '+15% baker output',
    'shop.bell.name': 'Cat Bell',
    'shop.bell.desc': 'Fish arrive 3 sec sooner',
    'shop.jar.name': 'Golden Jar',
    'shop.jar.desc': '+2 sec Fever ({s}s)',
    'shop.meteor.name': 'Meteor Flour',
    'shop.meteor.desc': '+30% to total bakery income',

    'wardrobe.tutTitle': "Chef's Wardrobe!",
    'wardrobe.tutText': 'Here you can spend green yarn balls on stylish headwear and neck accessories. Every bonus is permanent from the moment it is unlocked, so dress the cat however you like!',
    'wardrobe.tutOk': 'Beautiful!',

    'ach.title': 'Book of Achievements',
    'ach.tabAch': 'Achievements',
    'ach.tabPassport': 'Bakery Passport',
    'ach.progress': 'Unlocked {done} of {total} achievements',
    'ach.done': '✓ Completed',
    'ach.toastBadge': 'New achievement!',
    'ach.click_warmup.title': 'Paw Warm-Up',
    'ach.click_warmup.desc': 'Make your first 100 taps on the dough',
    'ach.click_master.title': 'Master Kneader',
    'ach.click_master.desc': 'Make 1,000 taps on the dough',
    'ach.first_batch.title': 'First Fresh Batch',
    'ach.first_batch.desc': 'Earn 10,000 cookies in total',
    'ach.cookie_millionaire.title': 'Cookie Millionaire',
    'ach.cookie_millionaire.desc': 'Bake 1,000,000 cookies all time',
    'ach.bakery_empire.title': 'Pastry Empire',
    'ach.bakery_empire.desc': 'Pass the 100,000,000 baking mark',
    'ach.lapkolap_brigade.title': 'Cat Brigade',
    'ach.lapkolap_brigade.desc': 'Hire 25 Pawclap bakers',
    'ach.hire_chef_murych.title': 'Star Chef in the Kitchen',
    'ach.hire_chef_murych.desc': 'Hire the legendary Chef Murych',
    'ach.automated_bakery.title': 'Full Staff',
    'ach.automated_bakery.desc': 'Hire at least 1 baker of every type',
    'ach.first_relocation.title': 'New Branch',
    'ach.first_relocation.desc': 'Make your first move to a new branch',
    'ach.fish_collector.title': 'Fish Collector',
    'ach.fish_collector.desc': 'Catch 20 golden fish',
    'ach.wardrobe_fan.title': 'Bakery Fashionista',
    'ach.wardrobe_fan.desc': 'Buy any 5 items in the Wardrobe',
    'ach.fever_veteran.title': 'Fever Baker',
    'ach.fever_veteran.desc': 'Activate Baking Fever 10 times',
    'ach.box_opener.title': 'Surprise Opener',
    'ach.box_opener.desc': 'Open 30 surprise parcels',
    'ach.cookie_billionaire.title': 'Cookie Billionaire',
    'ach.cookie_billionaire.desc': 'Bake 1,000,000,000 cookies all time',
    'ach.speed_demon.title': 'Speed Starter',
    'ach.speed_demon.desc': 'Reach passive income above 50,000 per second',

    'pass.time': 'Time in game',
    'pass.totalBaked': 'Total baked',
    'pass.totalClicks': 'Total clicks',
    'pass.fishCaught': 'Fish caught',
    'pass.boxesOpened': 'Parcels opened',
    'pass.relocations': 'Relocations (prestige)',
    'pass.clickPower': 'Click power',
    'pass.clickPowerValue': '{n} per click',
    'pass.passive': 'Passive income',
    'pass.critChance': 'Crit chance',
    'pass.timeHours': '{h}h {m}m',
    'pass.timeMinutes': '{m}m {s}s',
    'pass.timeSeconds': '{s}s',

    'wheel.title': 'Cat Wheel',
    'wheel.close': 'Close',
    'wheel.subtitle': 'Spin the wheel and grab super bonuses for the kitchen!',
    'wheel.spinFree': 'Spin for free',
    'wheel.spinAd': 'Spin for an ad',
    'wheel.s1': '+1 Fish',
    'wheel.s2': '300s baking',
    'wheel.s3': '+2 Yarn',
    'wheel.s4': 'Sugar x3 (30s)',
    'wheel.s5': '+3 Fish',
    'wheel.s6': '600s baking',
    'wheel.s7': '+4 Yarn',
    'wheel.s8': '+1 Star',
    'wheel.prizeTitle': 'Wheel of Fortune prize!',
    'wheel.fishDesc': 'The arrow landed on a golden scale for rare Shop artifacts!',
    'wheel.fishAmount': '+{n} Golden Fish',
    'wheel.yarnDesc': 'Cozy emerald yarn balls for stylish outfits and chef hats!',
    'wheel.yarnAmount': '+{n} Yarn Balls',
    'wheel.starTitle': 'Royal jackpot!',
    'wheel.starDesc': 'Incredible luck! The wheel gifted a rarest permanent Michelin Star!',
    'wheel.starAmount': '+{n} Michelin Star',
    'wheel.sugarTitle': 'Sugar Rush!',
    'wheel.sugarDesc': 'A huge burst of energy! All bakers’ income is tripled for 30 seconds!',
    'wheel.sugarAmount': 'Baking x3 for 30 seconds!',
    'wheel.cookiesDesc': 'A hot baking payout straight from the ovens for a full {n} seconds of income!',
    'wheel.cookiesAmount': '+{n} cookies',

    'box.title': 'Parcel from the chef!',
    'box.claim': 'Claim the reward!',
    'box.cashTitle': 'Bakery jackpot!',
    'box.cashDesc': 'The box held a select stash of premium flour from the chef!',
    'box.cashAmount': '+{n} cookies',
    'box.yarnTitle': 'Yarn for the chef!',
    'box.yarnDesc': 'Soft balls of emerald yarn for new outfits and headwear!',
    'box.yarnAmount': '+{n} yarn balls',
    'box.sugarTitle': 'Sugar Rush!',
    'box.sugarDesc': 'The pastry chefs hit culinary ecstasy! The whole bakery’s baking is tripled for 20 seconds!',
    'box.sugarAmount': 'Baking x3 for 20 seconds!',
    'box.fishTitle': 'Rare catch!',
    'box.fishDesc': 'At the very bottom of the box glimmers a precious golden fish for the Rarities Shop!',
    'box.fishAmount': '+1 Golden Fish',
    'fish.caughtTitle': 'Golden catch!',
    'fish.caughtDesc': 'A rare scaly beauty landed right in the paws!',
    'fish.caughtAmount': '+1 Golden Fish',
    'bubble.toastBadge': 'Rainbow magic!',
    'bubble.toastTitle': 'All bubbles popped!',

    'order.diffEasy': 'Easy order',
    'order.diffMedium': 'Special order',
    'order.diffHard': 'Royal challenge',
    'order.title': 'Urgent contract!',
    'order.goal': 'Boost the kitchen to the target baking rate by buying bakers and upgrades:',
    'order.now': 'Now:',
    'order.need': 'Needed:',
    'order.timeLeft': 'Time left:',
    'order.rewardHeader': 'Reward on completion:',
    'order.rewardCookies': '+{n} cookies',
    'order.rewardBuff': 'Baking x{m} for {d}s',
    'order.rewardFish': '+{n} Golden Fish',
    'order.accept': 'Accept the challenge!',
    'order.closedTitle': 'Contract closed!',
    'order.closedText': 'Great kitchen boost! Your well-earned payout:',
    'order.closedBuff': 'Baking x{m} for {d}s!',
    'order.closedFish': 'Golden Fish',
    'order.claim': 'Claim the reward!',

    'offline.title': 'The cats baked while you were away!',
    'offline.timePrefix': 'You were gone for:',
    'offline.bonus': 'BONUS',
    'offline.adBadge': 'AD',
    'offline.claimDouble': 'Claim double baking',
    'offline.claimBase': 'Claim as is',
    'ad.unavailableBadge': 'Ad unavailable',
    'ad.unavailableTitle': 'Could not play the video',
    'ad.unavailableReward': 'Check your connection or disable your ad blocker',
    'ad.notCompletedBadge': 'Video not finished',
    'ad.notCompletedTitle': 'No reward given',
    'ad.notCompletedReward': 'Watch the ad to the end',

    'curguide.title': 'Bakery Currencies',
    'curguide.starsDesc': 'Awarded for opening new bakery branches in the “Branch” tab. They permanently increase paw power and the output of all bakers.',
    'curguide.fishDesc': 'Catch fish flying over the bakery and complete urgent contracts. Spend them in the “Shop” on rare artifacts.',
    'curguide.yarnDesc': 'Earned by petting the cat, from surprise parcels and by popping rainbow bubbles. They unlock outfits in the “Wardrobe”.',

    'settings.title': 'Bakery Settings',
    'settings.sfx': 'Sound effects',
    'settings.music': 'Background music',
    'settings.fullscreen': 'Fullscreen',
    'settings.resetWarn': 'Reset will wipe all baking, hired bakers and the wardrobe!',
    'settings.resetBtn': 'Reset all progress (Game Reset)',
    'settings.resetConfirmTitle': 'Really reset?',
    'settings.resetConfirmYes': 'YES, WIPE EVERYTHING',
    'settings.resetCancel': 'Cancel',

    'unit.h': 'h',
    'unit.m': 'min',
    'unit.s': 's',

    'num.s0': '',
    'num.s1': 'K',
    'num.s2': 'M',
    'num.s3': 'B',
    'num.s4': 'T',
    'num.s5': 'Qa',
    'num.s6': 'Qi',
    'num.unitH': 'h',
    'num.unitMin': 'min',
    'num.unitSec': 'sec',
    'unit.thousands': 'K',
    'unit.millions': 'M',
    'unit.billions': 'B',
    'fever.ariaIdle': 'Pet the baker cat',
    'fever.ariaCooldown': 'Fever gauge cooling down: {s}s',

    /* Patch 3.1: keys that previously had no translation (fell back to ru) */
    'common.maxUpper': 'MAX',
    'common.secShort': 's',
    'game.critSuffix': 'CRIT!',
    'purr.ultraLabel': 'Ultra Bake',
    'purr.ultraToastBadge': 'Ultra Bake!',
    'purr.ultraToastTitle': 'Click x2 for 10 seconds!',
    'purr.ultraToastReward': 'Purr Combo filled',
    'fish.escapeTitle': 'The fish slipped away!',
    'fish.escapeDesc': 'It flicked its tail and swam off, but dropped a yarn ball into the water!',
    'fish.escapeAmount': '+{n} Yarn Ball',
    'fish.lostTitle': 'The fish got away!',
    'fish.lostDesc': 'It dove into the deep, but kicked up a basket of fresh cookies from the bottom!'
  });
})();

/* ===========================================================================
   TR — Türkçe sözlük
   =========================================================================== */
(function () {
  'use strict';
  if (!window.I18N) return;

  window.I18N.extend('tr', {
    'meta.title': 'Koto Fırını: Mırlayan Somun',

    'common.on': 'AÇIK',
    'common.off': 'KAPALI',
    'common.max': 'MAKS',
    'common.lvl': 'Sv.',
    'common.sec': 'sn',
    'common.min': 'dk',
    'common.hour': 'sa',
    'common.perSec': '/sn',
    'common.locked': 'KİLİT',
    'common.buy': 'Satın al',
    'common.get': 'Al',

    'cur.stars': 'Michelin Yıldızları',
    'cur.fish': 'Altın Balıklar',
    'cur.yarn': 'Yumaklar',
    'header.rateInline': '/sn',
    'header.sleepTag': '(Uyku x2.5)',
    'btn.achievements': 'Başarımlar',
    'btn.settings': 'Ayarlar',
    'btn.wheel': 'Kedi Çarkı',

    'boost.activate': 'Etkinleştir',
    'boost.timelapseTitle': 'Anında hızlandırma (reklam izleyerek +2 saat pişirme)',
    'boost.timelapseLabel': '+2sa',
    'boost.summonTitle': 'Hazine çağır (Koli / Altın Balık)',
    'boost.summonLabel': 'Define',
    'boost.capToastBadge': 'Çarpan sınırı',
    'boost.capToastTitle': 'x2 zaten en üst düzeye kadar birikti',
    'boost.capToastReward': 'Sınır: {m} dk',
    'boost.adToastBadge': 'Çarpan ikiye katlandı!',
    'boost.adToastTitle': 'x2 pişirme 20 dakika daha etkin',
    'boost.adToastReward': 'Tüm gelirler arttı',
    'boost.timelapseToastBadge': 'Zaman makinesi!',
    'boost.timelapseToastTitle': '+2 saat pişirme hesaba eklendi!',
    'boost.fishToastBadge': 'Av çağrısı!',
    'boost.fishToastTitle': 'Altın Balık ekrana zıpladı!',
    'boost.fishToastReward': 'Hemen yakalayın!',
    'boost.boxToastBadge': 'Şefin kolisi!',
    'boost.boxToastTitle': 'Acil teslimat geldi!',
    'boost.boxToastReward': '3 kez dokunun!',
    'boost.adMock': 'Reklam oynatılıyor (yerel taklit 1 sn)...',

    'fever.ariaIdle': 'Fırıncı kediyi yoğur',
    'fever.ariaCooldown': 'Ateş göstergesi soğuyor: {s} sn',
    'purr.label': 'Mır Sesi Kombosu',
    'click.pawLabel': 'Patı Sv.',
    'menu.generators': 'Fırıncılar',
    'menu.prestige': 'Şube',
    'menu.shop': 'Dükkân',
    'menu.wardrobe': 'Gardırop',
    'batch.1': 'x1',
    'batch.10': 'x10',
    'batch.milestone': 'Bonus',
    'batch.max': 'Maks',

    'mood.sleep': 'Uyuyor: Pişirme x2.5 ({s} sn)',
    'mood.purr': 'Mırlıyor: Tıklama x1.5 ({s} sn)',
    'mood.zoomies': 'Koşuşturma: Ateş x2 ({s} sn)',
    'mood.pet': 'Kediyi okşa! {p}%',
    'mood.petDoneYarn': 'Mutlu mır! +1 yumak',
    'mood.petDoneCookies': 'Mutlu mır! +{n}',
    'sleepTag.text': '(Pişirme x2.5)',

    'crit.popup': '+{amount} KRİTİK!',

    'gen.lapkolap': 'Pati Çırpıcı',
    'gen.mur_pech': 'Mır Fırın',
    'gen.ponchik_master': 'Donut Ustası',
    'gen.kot_barista': 'Barista Kedi',
    'gen.courier': 'Kurye',
    'gen.chef_murych': 'Şef Murych',
    'gen.croissant_factory': 'Kruvasan Fabrikası',
    'gen.brioche_lord': 'Briyoş Lordu',
    'gen.molecular_chef': 'Moleküler Şef',
    'gen.cyber_autoclave': 'Siber Fırıncı 3000',
    'gen.nebular_baker': 'Nebula Fırıncısı',
    'gen.astral_portal': 'Baharat Portalı',
    'gen.spike': 'HIZ!',
    'gen.maxProgress': '{lv}/200 (MAKS)',
    'gen.ratePreview': '0 → +{v}{u}',

    'loc.loc_0': 'Samimi Mutfak',
    'loc.loc_1': 'Şehir Kafesi',
    'loc.loc_2': 'Kraliyet Sarayı',
    'loc.loc_3': 'Michelin Pastanesi',
    'loc.loc_4': 'Siber Fırın 2077',
    'loc.loc_5': 'Astral Gözlemevi',
    'locbonus.loc_0': 'Temel pişirme',
    'locbonus.loc_1': '+100% pişirme / +5 tıklama',
    'locbonus.loc_2': '+350% pişirme / +25 tıklama',
    'locbonus.loc_3': '+1000% pişirme / +100 tıklama',
    'locbonus.loc_4': '+2500% pişirme / +500 tıklama',
    'locbonus.loc_5': '+7500% pişirme / +2000 tıklama',

    'skin.default': 'Klasik',
    'skin.pink': 'Pembe Marshmallow',
    'skin.black': 'Dumanlı British',
    'skin.ginger': 'Zencefil Turuncu',
    'skin.blue': 'Nane Mavisi',
    'skin.green': 'Fıstık Çayı',
    'wardrobe.skinLabel': 'Renk:',
    'wardrobe.tabHead': 'Başlıklar',
    'wardrobe.tabNeck': 'Boyun ve Aksesuarlar',
    'wardrobe.btnEquip': 'Tak',
    'wardrobe.btnUnequip': 'Çıkar ✕',
    'wardrobe.btnDefault': 'Varsayılan ✓',
    'wardrobe.btnStageLocked': 'Konum {n}',
    'wardrobe.toastBadge': 'Şefin Gardırobu!',
    'wardrobe.toastTitle': 'Açıldı: {name}!',
    'wardrobe.toastReward': '{bonus} etkin!',

    'item.chef_hat_1.name': 'Aşçı Şapkası',
    'item.chef_hat_1.bonus': 'Temel',
    'item.chef_hat_1.desc': 'Çörek pişirmek için kalın kumaştan rahat bir şapka',
    'item.chef_hat_2.name': 'Uzun Şef Şapkası',
    'item.chef_hat_2.bonus': '+3% gelir',
    'item.chef_hat_2.desc': 'Düzgün kıvrımlı klasik uzun şef şapkası',
    'item.beret_royal.name': 'Tüylü Bordo Beret',
    'item.beret_royal.bonus': 'Tüm gelirlere +4%',
    'item.beret_royal.desc': 'Altın iğneli ve kabarık tüylü tantanalı usta şef beresi',
    'item.gold_crown.name': 'Michelin Tacı',
    'item.gold_crown.bonus': 'Tüm gelirlere +6%',
    'item.gold_crown.desc': 'En üst düzey üç yakutlu parıldayan altın taç',
    'item.cyber_visor.name': 'Siber Vizör 2077',
    'item.cyber_visor.bonus': 'Tıklama gücüne +8%',
    'item.cyber_visor.desc': 'Nişangâh ve pişirme verisi yansıtan neon holografik ekran',
    'item.astral_halo.name': 'Astral Halka',
    'item.astral_halo.bonus': 'Tüm gelirlere +10%',
    'item.astral_halo.desc': 'Etrafında yıldızlar uçuşan, nabız gibi atan kozmik enerji halkası',
    'item.glasses_cool.name': 'Havalı Gözlük',
    'item.glasses_cool.bonus': 'Tıklamaya +5%',
    'item.glasses_cool.desc': 'Parlak beyaz yansımalı siyah gözlük',
    'item.red_bow.name': 'Kırmızı Fiyonk',
    'item.red_bow.bonus': 'Ateşe +2 sn',
    'item.red_bow.desc': 'Kedinin sol kulağının yanında parlak ve dolgun kırmızı fiyonk',
    'item.flower_wreath.name': 'Sakura Çelengi',
    'item.flower_wreath.bonus': '+3% gelir',
    'item.flower_wreath.desc': 'Yapraklı, narin pembe çiçeklerden gür bir çelenk',
    'item.devil_horns.name': 'Yaramaz İmp',
    'item.devil_horns.bonus': 'Balık avına +10%',
    'item.devil_horns.desc': 'Alında sevimli yakut boynuzlar ve oklu küçük bir kuyruk',
    'item.love_hearts.name': 'Uçuşan Kalpler',
    'item.love_hearts.bonus': 'Ateşe +5%',
    'item.love_hearts.desc': 'Mutlu kedinin etrafında uçuşan üç narin kalp',
    'item.magic_tophat.name': 'Sihirbaz Silindir Şapkası',
    'item.magic_tophat.bonus': 'Tüm gelirlere +5%',
    'item.magic_tophat.desc': 'Mor kurdeleli ve altın tokalı ipek akşam silindir şapkası',
    'item.neck_none.name': 'Aksesuar Yok',
    'item.neck_none.bonus': 'Varsayılan',
    'item.neck_none.desc': 'Kedinin karnını ve çenesini serbest bırak',
    'item.red_bowtie.name': 'Boyun Papyonu',
    'item.red_bowtie.bonus': 'Tıklamaya +3%',
    'item.red_bowtie.desc': 'Karnında altın kilitli şık kırmızı papyon',
    'item.gold_medal.name': 'Şefin Altın Madalyası',
    'item.gold_medal.bonus': 'Balık avına +15%',
    'item.gold_medal.desc': 'Göğsüne takılmış, pati baskılı altın madalya',
    'item.ruby_collar.name': 'Yakut Tasma',
    'item.ruby_collar.bonus': 'Pişirmeye +10%',
    'item.ruby_collar.desc': 'Altın yuvalı yakut taşlı kırmızı kadife tasma',
    'item.neon_choker.name': 'Neon Choker',
    'item.neon_choker.bonus': 'Tıklama gücüne +8%',
    'item.neon_choker.desc': 'Neon süslemeli, parlayan siberpunk bant',
    'item.star_pendant.name': 'Yıldız Kolye',
    'item.star_pendant.bonus': 'Tüm gelirlere +12%',
    'item.star_pendant.desc': 'İnce zincirde parıldayan yıldız biçimli kolye ucu',
    'item.bell_collar.name': 'Çanlı Tasma',
    'item.bell_collar.bonus': 'Balık avına +5%',
    'item.bell_collar.desc': 'Uzaktan duyulan altın çanlı yumuşak tasma',
    'item.knit_scarf.name': 'Örgü Atkı',
    'item.knit_scarf.bonus': 'Pişirmeye +4%',
    'item.knit_scarf.desc': 'Şefkatli patilerle örülmüş sıcak çizgili atkı',
    'item.barista_bowtie.name': 'Barista Papyonu',
    'item.barista_bowtie.bonus': 'Sözleşme süresine +15%',
    'item.barista_bowtie.desc': 'Acil siparişler için kahve tonlarında düzgün bir papyon',
    'item.neon_collar.name': 'Gökkuşağı Tasma',
    'item.neon_collar.bonus': 'Gökkuşağı balonlarına x2 ödül',
    'item.neon_collar.desc': 'Gökkuşağı sırlı parlayan tasma',

    'prestige.branchNew': 'Yeni şube:',
    'prestige.branchMax': 'Maks. seviye şube',
    'prestige.badgeMult': '+{p}% pişirme / +{c} tıklama',
    'prestige.progressNext': 'Sonraki şube: {a} / {b} ({p}%)',
    'prestige.progressMax': 'Maksimum seviye şube',
    'prestige.tickMax': 'Maksimum seviye şube',
    'prestige.btnOpen': '“{name}” aç (+{n} Yıldız)',
    'prestige.btnRun': 'Yeni tur (+{n} Yıldız)',
    'prestige.btnRepeat': 'Tekrar taşın (+{n} Yıldız)',
    'prestige.needMore': 'Taşınmaya:',
    'prestige.tutTitle': 'Yeni fırın şubesi!',
    'prestige.tutText': 'Taşınmak işe alınan fırıncıları sıfırlar ama kalıcı Michelin Yıldızları kazandırır. Her yıldız temel tıklamaya kalıcı olarak +1 ekler ve fırının pasif gelirini +25% artırır!',
    'prestige.tutOk': 'Anladım!',
    'prestige.new1Title': 'Yeni şube: Şehir Kafesi!',
    'prestige.new1Text': 'Tebrikler! Fırınınız şehir seviyesine çıktı! Kediye uzun şef şapkası ve boyun papyonu açıldı, ayrıca +5 yeşil yumak verildi!',
    'prestige.new1Btn': 'Harika!',
    'prestige.new2Title': 'Yeni şube: Kraliyet Sarayı!',
    'prestige.new2Text': 'Pastacılık sanatının zaferi! Göğsünde patili altın usta madalyası parıldıyor, tüylü kadife beret açıldı ve +10 yeşil yumak kazanıldı!',
    'prestige.new2Btn': 'Yeni zirvelere!',

    'perk.start_van': 'Başlangıç Kamyoneti',
    'perk.start_van.desc': 'Taşındıktan hemen sonra seviye başına +2 Pati Çırpıcı verir',
    'perk.strong_paws': 'Güçlü Patiler',
    'perk.strong_paws.desc': 'Seviye başına tıklama gücüne +25% (en fazla +250%, maks. Sv. 10)',
    'perk.cat_sleep': 'Kedi Uykusu',
    'perk.cat_sleep.desc': 'Çevrimdışı maksimum uykuyu artırır: 4sa → 6sa → 8sa → 12sa → 16sa',
    'perk.bulk_buy': 'Toptan Alım',
    'perk.bulk_buy.desc': 'Tüm fırıncılarda kalıcı -1% indirim (en fazla -10%)',
    'perk.generous_inspector': 'Cömert Müfettiş',
    'perk.generous_inspector.desc': 'Şubeler için pişirme eşiğini seviye başına 4% düşürür (en fazla -40%)',
    'perk.auto_baker': 'Oto Fırıncı',
    'perk.auto_baker.desc': 'Seviye başına saniyede 2 kez kediye otomatik tıklama (en fazla 10/sn). Ateş göstergesini doldurmaz ve kritik vurmaz',
    'perk.crit_crust': 'Çıtır Kritik',
    'perk.crit_crust.desc': 'Seviye başına +3% kritik tıklama şansı (kritik çarpanı x5)',
    'perk.fish_magnet': 'Balık Mıknatısı',
    'perk.fish_magnet.desc': 'Balıklar 25% daha yavaş uçar ve daha sık görünür',
    'perk.paw_memory': 'Pati Hafızası',
    'perk.paw_memory.desc': 'Taşındıktan sonra tıklama yükseltmelerinin seviye başına 5%’ini korur',

    'shop.tutTitle': 'Nadir Eşyalar Dükkânı!',
    'shop.tutText': 'Burada yakalanan altın balıkları Ateş hızı, tıklama gücü ve sadık fırıncıların yardımı için kalıcı yükseltmelere çevirebilirsin!',
    'shop.tutOk': 'Harika!',
    'shop.catnip.name': 'Kedi Nanesi',
    'shop.catnip.desc': 'Ateş hızına +25%',
    'shop.pin.name': 'Altın Oklava',
    'shop.pin.desc': 'Tıklama ve sinerjiye +15%',
    'shop.sauce.name': 'Kremalı Sos',
    'shop.sauce.desc': 'Fırıncı çıktısına +15%',
    'shop.bell.name': 'Kedi Zili',
    'shop.bell.desc': 'Balık 3 sn daha erken gelir',
    'shop.jar.name': 'Altın Kavanoz',
    'shop.jar.desc': 'Ateşe +2 sn ({s}sn)',
    'shop.meteor.name': 'Meteor Unu',
    'shop.meteor.desc': 'Fırının toplam gelirine +30%',

    'wardrobe.tutTitle': 'Şefin Gardırobu!',
    'wardrobe.tutText': 'Burada yeşil yumaklarla şık başlıklar ve boyun aksesuarları deneyebilirsin. Tüm bonuslar açıldığı andan itibaren kalıcıdır, bu yüzden kediyi istediğin gibi giydir!',
    'wardrobe.tutOk': 'Ne güzel!',

    'ach.title': 'Başarımlar Kitabı',
    'ach.tabAch': 'Başarımlar',
    'ach.tabPassport': 'Fırın Pasaportu',
    'ach.progress': '{total} başarımdan {done} tanesi açıldı',
    'ach.done': '✓ Tamamlandı',
    'ach.toastBadge': 'Yeni başarım!',
    'ach.click_warmup.title': 'Pati Isınması',
    'ach.click_warmup.desc': 'Hamura ilk 100 dokunuşu yap',
    'ach.click_master.title': 'Usta Yoğurucu',
    'ach.click_master.desc': 'Hamura 1.000 kez dokun',
    'ach.first_batch.title': 'İlk Taze Fırın',
    'ach.first_batch.desc': 'Toplam 10.000 çörek kazan',
    'ach.cookie_millionaire.title': 'Çörek Milyoneri',
    'ach.cookie_millionaire.desc': 'Toplamda 1.000.000 çörek pişir',
    'ach.bakery_empire.title': 'Hamur İşi İmparatorluğu',
    'ach.bakery_empire.desc': '100.000.000 pişirme sınırını aş',
    'ach.lapkolap_brigade.title': 'Kedi Tugayı',
    'ach.lapkolap_brigade.desc': '25 Pati Çırpıcı fırıncı işe al',
    'ach.hire_chef_murych.title': 'Mutfakta Yıldız Şef',
    'ach.hire_chef_murych.desc': 'Efsanevi Şef Murych’ı işe al',
    'ach.automated_bakery.title': 'Tam Kadro',
    'ach.automated_bakery.desc': 'Her türden en az 1 fırıncı işe al',
    'ach.first_relocation.title': 'Yeni Şube',
    'ach.first_relocation.desc': 'Yeni bir şubeye ilk taşınmanı yap',
    'ach.fish_collector.title': 'Balık Koleksiyoncusu',
    'ach.fish_collector.desc': '20 altın balık yakala',
    'ach.wardrobe_fan.title': 'Fırın Modacısı',
    'ach.wardrobe_fan.desc': 'Gardıroptan herhangi 5 eşya satın al',
    'ach.fever_veteran.title': 'Ateşli Fırıncı',
    'ach.fever_veteran.desc': 'Pişirme Ateşini 10 kez etkinleştir',
    'ach.box_opener.title': 'Sürpriz Açıcı',
    'ach.box_opener.desc': '30 sürpriz koli aç',
    'ach.cookie_billionaire.title': 'Çörek Milyarderi',
    'ach.cookie_billionaire.desc': 'Toplamda 1.000.000.000 çörek pişir',
    'ach.speed_demon.title': 'Hızlı Mayalama',
    'ach.speed_demon.desc': 'Saniyede 50.000 üzeri pasif gelire ulaş',

    'pass.time': 'Oyunda geçen süre',
    'pass.totalBaked': 'Toplam pişirilen',
    'pass.totalClicks': 'Toplam tıklama',
    'pass.fishCaught': 'Yakalanan balık',
    'pass.boxesOpened': 'Açılan koli',
    'pass.relocations': 'Taşınma (prestij)',
    'pass.clickPower': 'Tıklama gücü',
    'pass.clickPowerValue': 'tıklama başına {n}',
    'pass.passive': 'Pasif gelir',
    'pass.critChance': 'Kritik şansı',
    'pass.timeHours': '{h} sa {m} dk',
    'pass.timeMinutes': '{m} dk {s} sn',
    'pass.timeSeconds': '{s} sn',

    'wheel.title': 'Kedi Çarkı',
    'wheel.close': 'Kapat',
    'wheel.subtitle': 'Çarkı çevir ve mutfağa süper bonuslar kazan!',
    'wheel.spinFree': 'Ücretsiz çevir',
    'wheel.spinAd': 'Reklamla çevir',
    'wheel.s1': '+1 Balık',
    'wheel.s2': '300sn pişirme',
    'wheel.s3': '+2 Yumak',
    'wheel.s4': 'Şeker x3 (30sn)',
    'wheel.s5': '+3 Balık',
    'wheel.s6': '600sn pişirme',
    'wheel.s7': '+4 Yumak',
    'wheel.s8': '+1 Yıldız',
    'wheel.prizeTitle': 'Çarkıfelek ödülü!',
    'wheel.fishDesc': 'Ok, Dükkândaki nadir eserler için altın bir pula düştü!',
    'wheel.yarnDesc': 'Şık kıyafetler ve şef şapkaları için yumuşak zümrüt yumaklar!',
    'wheel.fishAmount': '+{n} Altın Balık',
    'wheel.yarnAmount': '+{n} Yumak',
    'wheel.starTitle': 'Kraliyet ikramiyesi!',
    'wheel.starDesc': 'İnanılmaz şans! Çark, kalıcı ve çok nadir bir Michelin Yıldızı verdi!',
    'wheel.starAmount': '+{n} Michelin Yıldızı',
    'wheel.sugarTitle': 'Şeker Coşkusu!',
    'wheel.sugarDesc': 'Muazzam bir enerji patlaması! Tüm fırıncıların geliri 30 saniye boyunca 3 katına çıktı!',
    'wheel.sugarAmount': '30 saniye boyunca Pişirme x3!',
    'wheel.cookiesDesc': 'Sıcak fırınlardan tam {n} saniyelik gelir kadar sıcak bir pişirme ikramiyesi!',
    'wheel.cookiesAmount': '+{n} çörek',

    'box.title': 'Şeften koli geldi!',
    'box.claim': 'Ödülü al!',
    'box.cashTitle': 'Fırın ikramiyesi!',
    'box.cashDesc': 'Kutunun içinde şeften seçme kaliteli un vardı!',
    'box.cashAmount': '+{n} çörek',
    'box.yarnTitle': 'Şef için yumak!',
    'box.yarnDesc': 'Yeni kıyafetler ve başlıklar için yumuşak zümrüt yumaklar!',
    'box.yarnAmount': '+{n} yumak',
    'box.sugarTitle': 'Şeker Coşkusu!',
    'box.sugarDesc': 'Pastacılar mutfak vecdine kapıldı! Tüm fırının pişirmesi 20 saniye boyunca 3 katına çıktı!',
    'box.sugarAmount': '20 saniye boyunca Pişirme x3!',
    'box.fishTitle': 'Nadir av!',
    'box.fishDesc': 'Kutunun en dibinde, Nadir Eşyalar Dükkânı için değerli bir altın balık parıldıyor!',
    'box.fishAmount': '+1 Altın Balık',
    'fish.caughtTitle': 'Altın av!',
    'fish.caughtDesc': 'Nadir pullu güzel doğruca patilere düştü!',
    'fish.caughtAmount': '+1 Altın Balık',
    'bubble.toastBadge': 'Gökkuşağı büyüsü!',
    'bubble.toastTitle': 'Tüm balonlar patlatıldı!',

    'order.diffEasy': 'Kolay sipariş',
    'order.diffMedium': 'Özel sipariş',
    'order.diffHard': 'Kraliyet görevi',
    'order.title': 'Acil sözleşme!',
    'order.goal': 'Fırıncı ve yükseltme alarak mutfağı hedef pişirme hızına çıkar:',
    'order.now': 'Şimdi:',
    'order.need': 'Gerekli:',
    'order.timeLeft': 'Kalan süre:',
    'order.rewardHeader': 'Tamamlama ödülü:',
    'order.rewardCookies': '+{n} çörek',
    'order.rewardBuff': '{d}sn boyunca Pişirme x{m}',
    'order.rewardFish': '+{n} Altın Balık',
    'order.accept': 'Görevi kabul et!',
    'order.closedTitle': 'Sözleşme kapandı!',
    'order.closedText': 'Harika mutfak hızlanması! Hak ettiğin ödeme:',
    'order.closedBuff': '{d}sn boyunca Pişirme x{m}!',
    'order.closedFish': 'Altın Balık',
    'order.claim': 'Ödülü al!',

    'offline.title': 'Kediler sen yokken de pişirdi!',
    'offline.timePrefix': 'Yokluğun:',
    'offline.bonus': 'BONUS',
    'offline.adBadge': 'REKLAM',
    'offline.claimDouble': 'İki kat pişirmeyi al',
    'offline.claimBase': 'Olduğu gibi al',
    'ad.unavailableBadge': 'Reklam kullanılamıyor',
    'ad.unavailableTitle': 'Video oynatılamadı',
    'ad.unavailableReward': 'Bağlantını kontrol et veya reklam engelleyiciyi kapat',
    'ad.notCompletedBadge': 'Video tamamlanmadı',
    'ad.notCompletedTitle': 'Ödül verilmedi',
    'ad.notCompletedReward': 'Reklamı sonuna kadar izle',

    'curguide.title': 'Fırın Para Birimleri',
    'curguide.starsDesc': '“Şube” sekmesinde yeni fırın şubeleri açtıkça verilir. Pati gücünü ve tüm fırıncıların çıktısını kalıcı olarak artırır.',
    'curguide.fishDesc': 'Fırının üzerinden uçan balıkları yakala ve acil sözleşmeleri tamamla. “Dükkân”da nadir eserlere harcanır.',
    'curguide.yarnDesc': 'Kediyi okşayarak, sürpriz kolilerden ve gökkuşağı balonlarını patlatarak kazanılır. “Gardırop”ta kıyafet açar.',

    'settings.title': 'Fırın Ayarları',
    'settings.sfx': 'Ses efektleri',
    'settings.music': 'Arka plan müziği',
    'settings.fullscreen': 'Tam ekran',
    'settings.resetWarn': 'Sıfırlama tüm pişirmeyi, işe alınan fırıncıları ve gardırobu siler!',
    'settings.resetBtn': 'Tüm ilerlemeyi sıfırla (Oyunu Sıfırla)',
    'settings.resetConfirmTitle': 'Emin misin?',
    'settings.resetConfirmYes': 'EVET, HER ŞEYİ SİL',
    'settings.resetCancel': 'İptal',

    'unit.h': 'sa',
    'unit.m': 'dk',
    'unit.s': 'sn',

    'num.s0': '',
    'num.s1': 'B',
    'num.s2': 'Mn',
    'num.s3': 'Mr',
    'num.s4': 'Tn',
    'num.s5': 'Kt',
    'num.s6': 'Kn',
    'num.unitH': 'sa',
    'num.unitMin': 'dk',
    'num.unitSec': 'sn',
    'unit.thousands': 'B',
    'unit.millions': 'Mn',
    'unit.billions': 'Mr',
    'fever.ariaIdle': 'Kedi fırıncıyı sev',
    'fever.ariaCooldown': 'Ateş ölçeği soğuyor: {s} sn',

    /* Patch 3.1: daha önce çevirisi olmayan anahtarlar (ru'ya düşüyordu) */
    'common.maxUpper': 'MAKS',
    'common.secShort': 'sn',
    'game.critSuffix': 'KRİTİK!',
    'purr.ultraLabel': 'Ultra Pişirme',
    'purr.ultraToastBadge': 'Ultra Pişirme!',
    'purr.ultraToastTitle': '10 saniye boyunca tıklama x2!',
    'purr.ultraToastReward': 'Mır Kombosu doldu',
    'fish.escapeTitle': 'Balık kayıp gitti!',
    'fish.escapeDesc': 'Kuyruğunu sallayıp yüzüp gitti ama suya bir yumak bıraktı!',
    'fish.escapeAmount': '+{n} Yumak',
    'fish.lostTitle': 'Balık kurtuldu!',
    'fish.lostDesc': 'Derinlere daldı ama dipten taze pişmiş bir sepet kurabiye çıkardı!'
  });
})();
