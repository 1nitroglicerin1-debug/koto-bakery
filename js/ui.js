/* ===========================================================================
   ui.js — инициализация интерфейса, render-функции, модалки, игровой цикл tick,
   обработчики событий и интеграция с Яндекс Игры SDK.
   Извлечено 1-в-1 из index.html (Фаза 1 рефакторинга).

   ВАЖНО: весь код initGame перенесён целиком в IIFE, чтобы сохранить
   замыкания (state, tabPanes, appRoot и пр.) без изменений логики.
   Глобальные зависимости: window.getSvgIcon, window.SoundFX,
   window.createInitialState, window.saveToLocal, window.formatNumber,
   window.calculateTotalRate и все конфиги из window.*
   =========================================================================== */

(function () {
  'use strict';

    /* Патч 3: локализация. T(key, params, fallback) тянет строку из window.I18N,
       при отсутствии словаря возвращает fallback или сам ключ. */
    function T(key, params, fallback) {
      const i18n = window.I18N;
      if (i18n && typeof i18n.t === 'function') {
        const val = i18n.t(key, params);
        if (val && val !== key) return val;
      }
      return fallback !== undefined ? fallback : key;
    }

    /* Строка без параметров — короткая обёртка для шаблонов */
    function TT(key, fallback) {
      return T(key, null, fallback);
    }

    function initGame() {
      let state = loadFromLocal();
      window.state = state; // Доступ для консоли F12
      let subCookieAccumulator = 0;

      const appRoot = document.getElementById('app-root');
      const cookiesDisplay = document.getElementById('cookies-display');
      const rateDisplay = document.getElementById('rate-display');
      const mainCookieIcon = document.getElementById('main-cookie-icon');
      if (mainCookieIcon) {
        mainCookieIcon.innerHTML = getSvgIcon('cookie', 30);
      }
      const starsDisplay = document.getElementById('stars-display');
      const fishDisplay = document.getElementById('fish-display');
      const yarnDisplay = document.getElementById('yarn-display');

      const locationBadgeIcon = document.getElementById('location-badge-icon');
      const locationBadgeName = document.getElementById('location-badge-name');

      const catHeadLayer = document.getElementById('cat-head-layer');
      const catNeckLayer = document.getElementById('cat-neck-layer');

      const doughTarget = document.getElementById('dough-target');
      const feverWrapper = document.getElementById('fever-wrapper');
      const feverRingProgress = document.getElementById('fever-ring-progress');
      const floatingContainer = document.getElementById('floating-container');
      const btnUpgradeClick = document.getElementById('btn-upgrade-click');
      const clickCostDisplay = document.getElementById('click-cost-display');
      const clickPowerDisplay = document.getElementById('click-power');
      const clickLevelVal = document.getElementById('click-level-val');

      const btnAdBoost = document.getElementById('btn-ad-boost');
      const adBoostTimer = document.getElementById('ad-boost-timer');

      const btnOpenAchievements = document.getElementById('btn-open-achievements');
      const btnOpenSettings = document.getElementById('btn-open-settings');

      const tabButtons = document.querySelectorAll('.tab-btn');
      const tabPanes = {
        generators: document.getElementById('tab-content-generators'),
        prestige: document.getElementById('tab-content-prestige'),
        shop: document.getElementById('tab-content-shop'),
        wardrobe: document.getElementById('tab-content-wardrobe')
      };

      const batchButtons = document.querySelectorAll('.batch-btn');
      const batchContainer = document.getElementById('batch-container');

      const offlineModal = document.getElementById('offline-modal');
      const offlineTimeSpent = document.getElementById('offline-time-spent');
      const offlineCookiesAmount = document.getElementById('offline-cookies-amount');
      const offlineDoubleAmount = document.getElementById('offline-double-amount');
      const btnClaimOfflineBase = document.getElementById('btn-claim-offline-base');
      const btnClaimOfflineDouble = document.getElementById('btn-claim-offline-double');

      const achievementsModal = document.getElementById('achievements-modal');
      const achievementsModalList = document.getElementById('achievements-modal-list');
      const passportModalList = document.getElementById('passport-modal-list');
      const achTabButtons = document.querySelectorAll('.modal-tab-btn[data-ach-tab]');
      const btnCloseAchievements = document.getElementById('btn-close-achievements');

      const tutorialModal = document.getElementById('tutorial-modal');
      const tutorialIcon = document.getElementById('tutorial-icon');
      const tutorialTitle = document.getElementById('tutorial-title');
      const tutorialText = document.getElementById('tutorial-text');
      const btnCloseTutorial = document.getElementById('btn-close-tutorial');

      const settingsModal = document.getElementById('settings-modal');
      const btnCloseSettings = document.getElementById('btn-close-settings');
      const btnToggleSound = document.getElementById('btn-toggle-sound');
      const soundIconIndicator = document.getElementById('sound-icon-indicator');
      const btnToggleMusic = document.getElementById('btn-toggle-music');
      const musicIconIndicator = document.getElementById('music-icon-indicator');
      const btnPromptReset = document.getElementById('btn-prompt-reset');
      const resetConfirmActions = document.getElementById('reset-confirm-actions');
      const btnExecuteReset = document.getElementById('btn-execute-reset');
      const btnCancelReset = document.getElementById('btn-cancel-reset');

      const toastCard = document.getElementById('achievement-toast');
      const toastTitle = document.getElementById('toast-title');
      const toastBadgeSlot = document.getElementById('toast-badge-slot');
      const toastIconSlot = document.getElementById('toast-icon-slot');
      const toastRewardSlot = document.getElementById('toast-reward');

      let currentBatchMode = '1';
      let autoClickAccumulator = 0;
      let purrComboValue = 0;
      let purrComboTapTimes = [];
      let purrComboGraceLeft = 0;
      let purrComboVisual = 0;
      let purrSpeedMult = 1;
      let purrComboLastLabelText = '';
      let ultraBakeActive = false;
      let ultraBakeRemaining = 0;
      const purrComboFillEl = document.getElementById('purr-combo-fill');
      const purrComboWrapEl = document.getElementById('purr-combo-wrap');
      const purrComboLabelEl = document.getElementById('purr-combo-label');
      let activeTabId = 'generators';
      let activeWardrobeSlot = 'head';
      let toastTimeoutId = null;
      let toastDeadline = 0;
      /* Патч 5: единый заменяемый обработчик кнопки обучения (без утечки listener). */
      let tutorialCloseHandler = null;

      function getCurrentLocationIndex(gameState) {
        const allTime = gameState.stats?.totalCookiesAllTime || 0;
        let activeIdx = 0;
        for (let i = 0; i < LOCATIONS_CONFIG.length; i++) {
          const loc = LOCATIONS_CONFIG[i];
          if (allTime >= loc.reqCookies) {
            activeIdx = i;
          }
        }
        return activeIdx;
      }

      // Center x/y and square size in the normalized 384px cat frame.
      const anchors = {
        chef_hat_1: [192, 79, 148], chef_hat_2: [192, 58, 124],
        beret_royal: [184, 67, 176], gold_crown: [192, 64, 140],
        cyber_visor: [192, 151, 172], glasses_cool: [192, 152, 177],
        astral_halo: [192, 33, 166], red_bow: [253, 95, 98],
        flower_wreath: [192, 102, 210], devil_horns: [192, 69, 143],
        love_hearts: [192, 46, 135], magic_tophat: [192, 65, 155],
        red_bowtie: [192, 253, 102], barista_bowtie: [192, 253, 104],
        gold_medal: [192, 264, 75], star_pendant: [192, 258, 107],
        ruby_collar: [192, 239, 154], neon_choker: [192, 235, 158],
        bell_collar: [192, 252, 152], knit_scarf: [192, 254, 145],
        neon_collar: [192, 246, 147]
      };
      const awake = document.getElementById('cat-eyes-awake');
      const asleep = document.getElementById('cat-eyes-asleep');
      const paws = document.getElementById('cat-front-paws');

      function setSource(img, url) {
        if (img.getAttribute('src') !== url) img.src = url;
      }

      function wear(layer, id) {
        if (layer.dataset.item === id) return;
        layer.dataset.item = id;
        const anchor = Object.hasOwn(anchors, id) && anchors[id];
        layer.hidden = !anchor;
        if (!anchor) return;
        const [x, y, size] = anchor;
        layer.style.left = `${x / 3.84}%`;
        layer.style.top = `${y / 3.84}%`;
        layer.style.width = `${size / 3.84}%`;
        setSource(layer, artUrl('wardrobe', id));
      }

      function updateCatCoat() {
        const skin = doughTarget.dataset.skin;
        const awakeUrl = artUrl('cat', `cat_${skin}`);
        setSource(awake, awakeUrl);
        const sleeping = activeCatMood === 'sleep';
        if (sleeping) {
          setSource(asleep, artUrl('cat', `cat_${skin}_sleep`));
          asleep.onload = updateSleepVisibility;
        }
        function updateSleepVisibility() {
          const ready = activeCatMood === 'sleep' && asleep.complete && asleep.naturalWidth > 0;
          asleep.hidden = !ready;
          awake.hidden = ready;
          paws.hidden = catNeckLayer.hidden;
          if (!paws.hidden) setSource(paws, ready ? asleep.getAttribute('src') : awakeUrl);
        }
        updateSleepVisibility();
      }

      /* Флаг подавления рекламы на смену локации: performPrestige сам решает,
         когда показать Interstitial (строго после saveToLocal), поэтому на время
         его вызова updateCatVisuals не должен открывать рекламу вторым путём. */
      let suppressLocationInterstitial = false;

      function updateCatVisuals(gameState) {
        const stageIndex = Math.min(Math.max(0, gameState.meta?.prestigeCount || 0), LOCATIONS_CONFIG.length - 1);
        const locConfig = LOCATIONS_CONFIG[stageIndex] || LOCATIONS_CONFIG[0];
        const outfit = gameState.meta?.wardrobe || {};
        const skinId = CAT_SKINS_CATALOG.find(s => s.id === outfit.selectedSkin)?.id || 'default';
        if (doughTarget.dataset.skin !== skinId) {
          doughTarget.classList.remove(`cat-skin-${doughTarget.dataset.skin}`);
          doughTarget.dataset.skin = skinId;
          doughTarget.classList.add(`cat-skin-${skinId}`);
        }
        wear(catHeadLayer, outfit.equippedHead || 'chef_hat_1');
        wear(catNeckLayer, outfit.equippedNeck || 'neck_none');
        updateCatCoat();
        locationBadgeName.textContent = T('loc.' + locConfig.id, null, locConfig.name);
        if (appRoot.dataset.location === locConfig.id) return;
        appRoot.dataset.location = locConfig.id;
        LOCATIONS_CONFIG.forEach((loc, i) => {
          appRoot.classList.toggle(`theme-bakery-${i}`, i === stageIndex);
          if (loc.bgClass) appRoot.classList.toggle(loc.bgClass, i === stageIndex);
        });
        appRoot.classList.toggle('theme-dark', stageIndex >= 3);
        appRoot.style.setProperty('--scene', `url("${new URL(artUrl('bg', 'bg_' + locConfig.id), document.baseURI).href}")`);
        locationBadgeIcon.innerHTML = locConfig.icon;

        const feverRingPath = document.getElementById('fever-ring-progress');
        const feverRingBg = document.querySelector('.fever-ring .ring-bg');
        const feverRingSvg = document.querySelector('.fever-ring');
        if (feverRingPath) {
          feverRingPath.style.stroke = locConfig.ringColor || 'url(#feverGlowGrad)';
        }
        if (feverRingBg) {
          feverRingBg.style.stroke = locConfig.ringColor ? `${locConfig.ringColor}38` : 'rgba(180, 83, 9, 0.22)';
        }
        if (feverRingSvg) {
          feverRingSvg.style.filter = locConfig.ringFilter || 'none';
        }
        /* Мягкая точка Interstitial на смене локации (покупка/разблокировка
           филиала). Досюда доходим ТОЛЬКО при реальной смене локации (ранний
           return выше). Гейт 120 c активной вкладки: свежезагруженный игрок
           рекламу на первой смене не получает. Внутри — общий 180 c кулдаун
           и 45 c пауза после Rewarded. Из performPrestige вызов подавляется
           флагом: там реклама идёт после saveToLocal. */
        if (!suppressLocationInterstitial) {
          try {
            if (typeof maybeShowFullscreenAd === 'function') {
              maybeShowFullscreenAd({ minSessionMs: 120000 });
            }
          } catch (e) {}
        }
      }

      function showTutorial(icon, title, text, btnText, onConfirm) {
        /* Патч 5 (P2-6): снимаем прежний обработчик до навешивания нового —
           повторный вызов больше не накапливает listener'ы на кнопке. */
        if (tutorialCloseHandler) {
          btnCloseTutorial.removeEventListener('click', tutorialCloseHandler);
          tutorialCloseHandler = null;
        }
        tutorialIcon.innerHTML = icon;
        tutorialTitle.innerHTML = title;
        tutorialText.innerHTML = text;
        btnCloseTutorial.textContent = btnText;
        tutorialModal.classList.remove('hidden');

        const handler = () => {
          if (tutorialCloseHandler === handler) tutorialCloseHandler = null;
          btnCloseTutorial.removeEventListener('click', handler);
          tutorialModal.classList.add('hidden');
          if (onConfirm) onConfirm();
        };
        tutorialCloseHandler = handler;
        btnCloseTutorial.addEventListener('click', handler);
      }

      /* Программное закрытие обучения (Escape / клик по подложке): тот же путь,
         что и кнопка «Понятно!», чтобы onConfirm выполнился ровно один раз. */
      function closeTutorialFromOutside() {
        if (tutorialModal.classList.contains('hidden')) return true;
        if (typeof tutorialCloseHandler === 'function') {
          tutorialCloseHandler();
        } else {
          tutorialModal.classList.add('hidden');
        }
        return true;
      }

      function showGenericToast(icon, badge, title, rewardHtml) {
        const stack = toastCard.parentElement;
        if (toastTimeoutId) {
          clearTimeout(toastTimeoutId);
          const previous = toastCard.cloneNode(true);
          previous.removeAttribute('id');
          previous.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
          stack.append(previous);
          setTimeout(() => previous.remove(), Math.max(0, toastDeadline - performance.now()));
          if (stack.children.length > 3) stack.children[1].remove();
        }
        toastDeadline = performance.now() + 3500;
        toastIconSlot.innerHTML = icon;
        toastBadgeSlot.textContent = badge;
        toastTitle.textContent = title;
        toastRewardSlot.innerHTML = rewardHtml;
        toastCard.classList.remove('hidden');
        SoundFX.playBuy(state.settings.soundMuted);
        toastTimeoutId = setTimeout(() => {
          toastCard.classList.add('hidden');
          toastTimeoutId = null;
        }, 3500);
      }

      function showAchievementToast(ach) {
        showGenericToast(getSvgIcon('trophy', 20), TT('ach.toastBadge', 'New achievement!'), ach.title, `+${ach.rewardFish} ${getFishIconSvg(16)}`);
      }

      /* Патч 3.2.10: тост о рекламе. Отдельная обёртка нужна по двум причинам:
         1) showRewardedAd живёт на уровне модуля и сам тосты показывать не умеет
            (showGenericToast замкнут внутри initGame) — пробрасываем мост;
         2) тост обязан быть ВИДЕН поверх открытой модалки офлайн-дохода
            (.modal-backdrop z-index 100 против .toast-card z-index 60), поэтому
            на время показа вешаем класс ad-alert с z-index 150. */
      function showAdToast(icon, badge, title, rewardHtml) {
        showGenericToast(icon, badge, title, rewardHtml);
        if (!toastCard) return;
        toastCard.classList.add('ad-alert');
        if (showAdToast._t) clearTimeout(showAdToast._t);
        showAdToast._t = setTimeout(() => toastCard.classList.remove('ad-alert'), 3600);
      }
      adToastBridge = showAdToast;

      function checkAndTriggerOffline(overrideSec = null) {
        const offlineData = calculateOfflineProgress(state, overrideSec);
        if (offlineData.isEligible) {
          offlineTimeSpent.textContent = formatTime(offlineData.effectiveSeconds, 'duration');
          offlineCookiesAmount.textContent = formatNumber(offlineData.baseEarned);
          offlineDoubleAmount.textContent = formatNumber(offlineData.doubleEarned);
          offlineModal.classList.remove('hidden');

          btnClaimOfflineBase.onclick = () => {
            /* Пока идёт ролик, 1x не выдаём: иначе игрок забрал бы базовую
               выручку и следом получил бы 2x за тот же самый сон. */
            if (window.isAdBusy && window.isAdBusy()) return;
            state.run.cookies += offlineData.baseEarned;
            state.run.lifetimeCookiesRun += offlineData.baseEarned;
            state.stats.totalCookiesAllTime += offlineData.baseEarned;
            saveToLocal(state);
            offlineModal.classList.add('hidden');
            renderStaticUI();
            /* Мягкая точка Interstitial: выручка уже начислена и сейв записан,
               модалка закрыта. 120 c текущей вкладки не требуем: сама модалка
               показывается только вернувшемуся игроку (>=300 c от первого старта
               и >=60 c отсутствия). Общий кулдаун 180 c и пауза 45 c после
               Rewarded остаются в силе внутри maybeShowFullscreenAd(). */
            try {
              if (typeof maybeShowFullscreenAd === 'function') maybeShowFullscreenAd();
            } catch (e) {}
          };

          btnClaimOfflineDouble.onclick = () => {
            /* Патч 3.2.10: раньше здесь doubleEarned начислялся СРАЗУ, без
               рекламы — это и был бесплатный x2. Теперь награда выдаётся
               строго из onRewarded через общую обёртку showRewardedAd. */
            showRewardedAd(() => {
              state.run.cookies += offlineData.doubleEarned;
              state.run.lifetimeCookiesRun += offlineData.doubleEarned;
              state.stats.totalCookiesAllTime += offlineData.doubleEarned;
              saveToLocal(state);
              offlineModal.classList.add('hidden');
              renderStaticUI();
            }, () => {
              /* Ролик не показан или закрыт досрочно: модалка остаётся открытой,
                 офлайн-выручка НЕ сгорает — можно повторить x2 или забрать 1x
                 кнопкой «Забрать просто так». Тост об ошибке уже показал
                 showRewardedAd. */
            });
          };
        }
      }

      checkAndTriggerOffline();

      let squashTimer = null;
      const triggerSquash = () => {
        if (squashTimer) clearTimeout(squashTimer);
        doughTarget.classList.add('squash');
        squashTimer = setTimeout(() => {
          doughTarget.classList.remove('squash');
          squashTimer = null;
        }, 60);
      };

      const catMoodBubble = document.getElementById('cat-mood-bubble');

      function clearCatMoodVisuals() {
        activeCatMood = null;
        const target = document.getElementById('dough-target');
        const wrapper = document.getElementById('fever-wrapper');
        const bubble = document.getElementById('cat-mood-bubble');

        if (target) target.classList.remove('cat-blissful');
        if (target) target.classList.remove('cat-zoomies');
        if (wrapper) wrapper.classList.remove('sleep-active');
        updateCatCoat();
        if (bubble) bubble.classList.add('hidden');

        if (typeof zzzSpawnInterval !== 'undefined' && zzzSpawnInterval) {
          clearInterval(zzzSpawnInterval);
          zzzSpawnInterval = null;
        }
        if (typeof purrHeartsInterval !== 'undefined' && purrHeartsInterval) {
          clearInterval(purrHeartsInterval);
          purrHeartsInterval = null;
        }
      }

      let zzzSpawnInterval = null;

      function spawnZzzLetter() {
        if (activeCatMood !== 'sleep') return;
        const letterEl = document.createElement('div');
        letterEl.className = 'sleep-zzz-particle';
        const letters = ['z', 'Z', 'Zzz'];
        letterEl.textContent = letters[Math.floor(Math.random() * letters.length)];
        letterEl.style.fontSize = `${13 + Math.floor(Math.random() * 5)}px`;
        letterEl.style.top = '48px';
        letterEl.style.right = '46px';
        feverWrapper.appendChild(letterEl);
        setTimeout(() => letterEl.remove(), 1800);
      }

      const MOOD_CONFIG = {
        sleepDuration: 15000,
        purrDuration: 15000,
        petTimeout: 12000,
        petTaps: 5
      };

      let purrHeartsInterval = null;

      function spawnAmbientPurrHeart() {
        if (activeCatMood !== 'purr') return;
        const rect = doughTarget.getBoundingClientRect();
        const startX = rect.left + rect.width * (0.3 + Math.random() * 0.4);
        const startY = rect.top + rect.height * (0.3 + Math.random() * 0.4);
        spawnPurrHeart(startX, startY);
      }

      function updateMoodStatusPill() {
        if (!activeCatMood) {
          catMoodBubble.classList.add('hidden');
          return;
        }
        const remainingSec = Math.max(1, Math.ceil((moodTimerEnd - Date.now()) / 1000));
        catMoodBubble.classList.remove('hidden');

        if (activeCatMood === 'sleep') {
          catMoodBubble.classList.remove('interactive');
          catMoodBubble.innerHTML = `${getSvgIcon('cat_sleep', 15)} ${T('mood.sleep', { s: remainingSec }, 'Sleeping: Baking x2.5 ({s}s)')}`;
        } else if (activeCatMood === 'purr') {
          catMoodBubble.classList.remove('interactive');
          catMoodBubble.innerHTML = `${getSvgIcon('heart', 15)} ${T('mood.purr', { s: remainingSec }, 'Purring: Click x1.5 ({s}s)')}`;
        } else if (activeCatMood === 'zoomies') {
          catMoodBubble.classList.remove('interactive');
          catMoodBubble.innerHTML = `${getSvgIcon('lightning', 15)} ${T('mood.zoomies', { s: remainingSec }, 'Zoomies: Fever x2 ({s}s)')}`;
        } else if (activeCatMood === 'pet' || activeCatMood === 'scratch') {
          catMoodBubble.classList.add('interactive');
          catMoodBubble.innerHTML = `${getSvgIcon('paw', 15)} ${T('mood.pet', { p: Math.floor(petProgress) }, 'Pet the cat! {p}%')}`;
        }
      }

      function triggerCatMoodEvent(forcedType = null) {
        if (state.boosts.feverActive) return;

        // Полная очистка предыдущих интервалов перед установкой нового настроения
        if (zzzSpawnInterval) {
          clearInterval(zzzSpawnInterval);
          zzzSpawnInterval = null;
        }
        if (purrHeartsInterval) {
          clearInterval(purrHeartsInterval);
          purrHeartsInterval = null;
        }

        const events = ['purr', 'sleep', 'scratch', 'zoomies'];
        const selectedMood = forcedType || events[Math.floor(Math.random() * events.length)];
        const now = Date.now();

        // Снимаем визуал, не затирая новое настроение
        const target = document.getElementById('dough-target');
        const wrapper = document.getElementById('fever-wrapper');
        if (target) target.classList.remove('cat-blissful');
        if (wrapper) wrapper.classList.remove('sleep-active');
        if (target) target.classList.remove('cat-zoomies');

        activeCatMood = selectedMood;
        updateCatCoat();

        const moodExtraMs = ((typeof getWardrobeEffect === 'function' ? getWardrobeEffect(state, 'sleepAndPurrDurationBonus') : 0) || 0) * 1000;

        if (activeCatMood === 'purr') {
          moodTimerEnd = now + MOOD_CONFIG.purrDuration + moodExtraMs;
          doughTarget.classList.add('cat-blissful');
          spawnAmbientPurrHeart();
          purrHeartsInterval = setInterval(spawnAmbientPurrHeart, 900);
        } else if (activeCatMood === 'sleep') {
          moodTimerEnd = now + MOOD_CONFIG.sleepDuration + moodExtraMs;
          feverWrapper.classList.add('sleep-active');
          spawnZzzLetter();
          zzzSpawnInterval = setInterval(spawnZzzLetter, 850);
        } else if (activeCatMood === 'zoomies') {
          /* Тыгыдык: короткая 9-секундная вспышка, во время которой шкала Лихорадки растёт вдвое быстрее */
          moodTimerEnd = now + Math.max(6000, Math.round(MOOD_CONFIG.purrDuration * 0.6)) + moodExtraMs;
          doughTarget.classList.add('cat-zoomies');
          SoundFX.playClick(state.settings?.soundMuted);
        } else if (activeCatMood === 'scratch' || activeCatMood === 'pet') {
          activeCatMood = 'pet';
          moodTimerEnd = now + 15000; // 15 секунд на поглаживание
          petProgress = 0;
          doughTarget.classList.add('cat-blissful');
        }

        updateMoodStatusPill();
      }

      function completePetEvent() {
        activeCatMood = null;
        petProgress = 100;
        catMoodBubble.classList.remove('interactive');

        if (navigator.vibrate) navigator.vibrate([30, 50, 30]);

        const givesYarn = Math.random() < 0.30;
        let rewardHtml = '';

        if (givesYarn) {
          state.meta.yarn += 1;
          rewardHtml = `${TT('mood.petDoneYarn', 'Happy purr! +1')} ${getYarnIconSvg(15)}`;
        } else {
          const currentCps = calculateTotalRate(state);
          const rawCap = currentCps > 0 
            ? Math.min(currentCps * 45, Math.max(120, Math.floor(state.run.cookies * 0.06)))
            : getClickPower(state) * 20;
          const cookiesPrize = Math.max(60, Math.floor(rawCap));
          state.run.cookies += cookiesPrize;
          state.run.lifetimeCookiesRun += cookiesPrize;
          state.stats.totalCookiesAllTime += cookiesPrize;
          rewardHtml = `${T('mood.petDoneCookies', { n: formatNumber(cookiesPrize) }, 'Happy purr! +{n}')} ${getSvgIcon('cookie', 15)}`;
        }

        catMoodBubble.innerHTML = rewardHtml;
        SoundFX.playFever(state.settings.soundMuted);

        setTimeout(() => {
          clearCatMoodVisuals();
          catMoodBubble.classList.add('hidden');
        }, 1400);

        saveToLocal(state);
        renderStaticUI();
      }

      function handleCatStroke(clientX, clientY) {
        if (window.PauseManager && window.PauseManager.isPaused()) return;
        if (activeCatMood !== 'pet' && activeCatMood !== 'scratch') return;
        if (!isPointerDownOnCat) return;

        const dist = Math.hypot(clientX - lastPetMoveX, clientY - lastPetMoveY);
        if (dist > 8) {
          lastPetMoveX = clientX;
          lastPetMoveY = clientY;

          petProgress = Math.min(100, petProgress + 1.25);
          updateMoodStatusPill();

          const now = performance.now();
          if (now - lastPetHeartTime > 260) {
            lastPetHeartTime = now;
            spawnPurrHeart(clientX, clientY);
            if (navigator.vibrate) navigator.vibrate(12);
          }

          if (petProgress >= 100) {
            isPointerDownOnCat = false;
            completePetEvent();
          }
        }
      }

      feverWrapper.addEventListener('pointerdown', (e) => {
        /* Патч 5 (P1-1): на паузе (реклама, модалка, скрытая вкладка, blur)
           клик по коту не должен начислять выпечку, Мур-комбо и Лихорадку. */
        if (window.PauseManager && window.PauseManager.isPaused()) return;
        registerPurrTap();
        isPointerDownOnCat = true;
        lastPetMoveX = e.clientX;
        lastPetMoveY = e.clientY;

        try {
          const ripple = document.createElement('div');
          ripple.className = 'click-ripple';
          const fr = feverWrapper.getBoundingClientRect();
          const maxDim = Math.max(fr.width, fr.height);
          ripple.style.left = `${e.clientX - fr.left}px`;
          ripple.style.top = `${e.clientY - fr.top}px`;
          ripple.style.width = `${maxDim}px`;
          ripple.style.height = `${maxDim}px`;
          feverWrapper.appendChild(ripple);
          setTimeout(() => { if (ripple.parentNode) ripple.remove(); }, 500);
        } catch (err) {}

        triggerSquash();
        processTap(state, floatingContainer, e.clientX, e.clientY);
        checkAchievements(state, showAchievementToast);
        renderStaticUI();
      });

      window.addEventListener('pointermove', (e) => {
        if (isPointerDownOnCat) {
          handleCatStroke(e.clientX, e.clientY);
        }
      });

      window.addEventListener('pointerup', () => {
        isPointerDownOnCat = false;
      });

      window.addEventListener('pointercancel', () => {
        isPointerDownOnCat = false;
      });

      feverWrapper.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (isPointerDownOnCat && e.touches[0]) {
          handleCatStroke(e.touches[0].clientX, e.touches[0].clientY);
        }
      }, { passive: false });

      btnUpgradeClick.addEventListener('click', () => {
        if (buyClickUpgrade(state)) {
          SoundFX.playBuy(state.settings.soundMuted);
          renderStaticUI();
        }
      });

      btnAdBoost.addEventListener('click', () => {
        /* Патч 2.3: стакинг +20 мин сохранён, но накопленное время ограничено
           AD_BOOST_CAP_MS (60 мин вперёд). На потолке — тост вместо ролика. */
        const nowAd = Date.now();
        const currentEnd = Math.max(nowAd, state.boosts.adMultiplierExpiresAt || 0);
        if ((currentEnd - nowAd) + AD_BOOST_STEP_MS > AD_BOOST_CAP_MS) {
          showGenericToast(getSvgIcon('lightning', 22), TT('boost.capToastBadge', 'Multiplier limit'), TT('boost.capToastTitle', 'x2 is already stacked to the maximum'), T('boost.capToastReward', { m: Math.round(AD_BOOST_CAP_MS / 60000) }, 'Cap: {m} min'));
          return;
        }
        showRewardedAd(() => {
          const currentExpiry = Math.max(Date.now(), state.boosts.adMultiplierExpiresAt || 0);
          state.boosts.adMultiplierExpiresAt = Math.min(currentExpiry + AD_BOOST_STEP_MS, Date.now() + AD_BOOST_CAP_MS);
          SoundFX.playBuy(state.settings.soundMuted);
          saveToLocal(state);
          renderStaticUI();
          showGenericToast(getSvgIcon('lightning', 22), TT('boost.adToastBadge', 'Multiplier doubled!'), TT('boost.adToastTitle', 'Baking x2 is active for 20 more minutes'), TT('boost.adToastReward', 'All income increased'));
        });
      });

      // Механика 2: Мгновенный таймлапс (+2 часа выпечки)
      const btnTimelapse = document.getElementById('btn-timelapse-boost');
      const timelapseLabel = document.getElementById('timelapse-btn-label');

      if (btnTimelapse) {
        btnTimelapse.addEventListener('click', () => {
          const now = Date.now();
          if ((state.boosts.timelapseCooldownUntil || 0) > now) return;

          showRewardedAd(() => {
            const currentRate = calculateTotalRate(state);
            const clickPower = getClickPower(state);
            const earned = currentRate > 0 ? (currentRate * 7200) : (clickPower * 1200);

            state.run.cookies += earned;
            state.run.lifetimeCookiesRun += earned;
            state.stats.totalCookiesAllTime += earned;
            state.boosts.timelapseCooldownUntil = Date.now() + (20 * 60 * 1000); // 20 мин кд

            SoundFX.playFever(state.settings.soundMuted);
            saveToLocal(state);
            renderStaticUI();
            showGenericToast(getSvgIcon('timelapse', 24), TT('boost.timelapseToastBadge', 'Time machine!'), TT('boost.timelapseToastTitle', '+2 hours of baking credited!'), `+${formatNumber(earned)} ${getSvgIcon('cookie', 16)}`);
          });
        });
      }

      // Механика 3: Гарантированный призыв Посылки или Рыбки
      const btnSummonSpawner = document.getElementById('btn-summon-spawner');
      if (btnSummonSpawner) {
        btnSummonSpawner.addEventListener('click', () => {
          showRewardedAd(() => {
            const summonFish = Math.random() < 0.5;
            if (summonFish) {
              spawnFlyingFish();
              nextFishSpawnTimestamp = Date.now() + 1000 * getNextFishIntervalSec();
              showGenericToast(getFishIconSvg(22), TT('boost.fishToastBadge', 'Catch summoned!'), TT('boost.fishToastTitle', 'A Golden Fish jumped onto the screen!'), TT('boost.fishToastReward', 'Catch it fast!'));
            } else {
              hideMysteryBox();
              spawnSurpriseBox();
              nextBoxSpawnTimestamp = Date.now() + 1000 * getNextBoxIntervalSec();
              showGenericToast(getSvgIcon('box', 22), TT('boost.boxToastBadge', 'Chef parcel!'), TT('boost.boxToastTitle', 'Express delivery has arrived!'), TT('boost.boxToastReward', 'Tap it 3 times!'));
            }
            SoundFX.playBuy(state.settings.soundMuted);
          });
        });
      }

      // Механика 1: Логика Колеса фортуны
      const modalWheel = document.getElementById('modal-fortune-wheel');
      const btnOpenWheel = document.getElementById('btn-open-wheel');
      const btnCloseWheel = document.getElementById('btn-close-wheel');
      const btnSpinWheel = document.getElementById('btn-spin-wheel');
      const spinWheelBtnText = document.getElementById('spin-wheel-btn-text');
      const wheelCanvas = document.getElementById('fortune-wheel-canvas');
      const wheelCap = new Image();
      const wheelIcons = { fish: new Image(), yarn: new Image(), star: new Image() };
      for (const image of [wheelCap, ...Object.values(wheelIcons)]) image.onload = drawFortuneWheel;

      // Resolve label keys at draw time, including late SDK language changes.
      const WHEEL_SECTORS = [
        { labelKey: 'wheel.s1', label: '+1 Fish', type: 'fish', val: 1 },
        { labelKey: 'wheel.s2', label: '300s baking', type: 'cookies', val: 300 },
        { labelKey: 'wheel.s3', label: '+2 Yarn', type: 'yarn', val: 2 },
        { labelKey: 'wheel.s4', label: 'Sugar x3 (30s)', type: 'sugar', val: 30 },
        { labelKey: 'wheel.s5', label: '+3 Fish', type: 'fish', val: 3 },
        { labelKey: 'wheel.s6', label: '600s baking', type: 'cookies', val: 600 },
        { labelKey: 'wheel.s7', label: '+4 Yarn', type: 'yarn', val: 4 },
        { labelKey: 'wheel.s8', label: '+1 Star', type: 'star', val: 1 }
      ];
      const wheelColors = {
        fish: ['#145682', '#239fcc', '#50c7df', '#10648d'],
        cookies: ['#b23913', '#f37a20', '#ffb638', '#d55215'],
        yarn: ['#0d6039', '#1d9851', '#80cf64', '#137459'],
        sugar: ['#a22245', '#ef4760', '#ff8391', '#bd254f'],
        star: ['#57268f', '#9051d4', '#c187f6', '#723198']
      };

      let isWheelSpinning = false;
      let wheelCurrentRotation = 0;

      // Coordinates in a 360-unit disc. Fit both edges of each row inside the wedge,
      // allowing for the gold spokes, cap, text outline and inner lip of the frame.
      function drawWheelRow(ctx, text, y, maxSize, slope, center, icon) {
        const iconWidth = icon ? 35 : 0;
        let size = maxSize;
        let width, metrics;
        do {
          ctx.font = `900 ${size}px "Segoe UI", Arial, sans-serif`;
          metrics = ctx.measureText(text);
          width = metrics.width + iconWidth;
          const depth = Math.abs(y) + (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) / 2 + 4;
          const inner = Math.max(43, depth / slope);
          const outer = Math.sqrt(168 ** 2 - depth ** 2);
          if (width / 2 <= Math.min(center - inner, outer - center)) break;
          size--;
        } while (size >= 10);

        const x = -width / 2;
        if (icon?.naturalWidth) {
          ctx.save();
          ctx.shadowColor = '#fff6bc';
          ctx.shadowBlur = ctx.canvas.width / 80;
          ctx.drawImage(icon, x, y - 16, 32, 32);
          ctx.restore();
        }
        const baseline = y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
        ctx.lineJoin = 'round';
        ctx.lineWidth = size * .17;
        ctx.strokeStyle = '#4d210f';
        ctx.shadowColor = '#46170599';
        ctx.shadowOffsetY = ctx.canvas.width / 240;
        ctx.strokeText(text, x + iconWidth, baseline);
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#fffbed';
        ctx.fillText(text, x + iconWidth, baseline);
      }

      function drawFortuneWheel() {
        if (modalWheel.classList.contains('hidden')) return;
        // CSS rotation changes getBoundingClientRect(), but not the disc's layout width.
        const side = Math.round(wheelCanvas.clientWidth * Math.max(2, window.devicePixelRatio));
        if (!side) return;
        if (wheelCanvas.width !== side) wheelCanvas.width = wheelCanvas.height = side;
        const ctx = wheelCanvas.getContext('2d');
        const r = side / 2;
        const arc = 2 * Math.PI / WHEEL_SECTORS.length;
        const labels = WHEEL_SECTORS.map(sec => TT(sec.labelKey, sec.label));
        wheelCanvas.setAttribute('aria-label', labels.join(', '));

        ctx.clearRect(0, 0, side, side);
        ctx.save();
        ctx.translate(r, r);
        ctx.scale(r / 180, r / 180);
        WHEEL_SECTORS.forEach((sec, i) => {
          const gradient = ctx.createRadialGradient(0, 0, 28, 0, 0, 180);
          wheelColors[sec.type].forEach((color, j) => gradient.addColorStop([0, .45, .83, 1][j], color));
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 180, i * arc, (i + 1) * arc);
          ctx.fill();
        });

        const rim = ctx.createRadialGradient(0, 0, 146, 0, 0, 180);
        rim.addColorStop(0, 'transparent');
        rim.addColorStop(.52, '#fff3bb30');
        rim.addColorStop(.83, '#6d260e42');
        rim.addColorStop(1, '#401603c9');
        ctx.fillStyle = rim;
        ctx.beginPath();
        ctx.arc(0, 0, 180, 0, Math.PI * 2);
        ctx.fill();

        const gold = ctx.createLinearGradient(0, -3, 0, 3);
        gold.addColorStop(0, '#9d4c16');
        gold.addColorStop(.34, '#fff7b2');
        gold.addColorStop(.66, '#ffc45b');
        gold.addColorStop(1, '#793209');
        WHEEL_SECTORS.forEach((sec, i) => {
          ctx.save();
          ctx.rotate(i * arc);
          ctx.fillStyle = gold;
          ctx.fillRect(0, -3, 180, 6);
          ctx.rotate(arc / 2);
          // On reopening, keep the previous result under the pointer and the text upright.
          const angle = (i + .5) * arc + (wheelCurrentRotation % 360) * Math.PI / 180;
          const center = Math.sin(angle) < -.99 ? 105 : 111;
          ctx.translate(center, 0);
          if (Math.cos(angle) < -1e-6) ctx.rotate(Math.PI);
          const label = labels[i];
          // The last token is the noun or, for the sugar bonus, the duration.
          const split = label.lastIndexOf(' ');
          const slope = Math.tan(arc / 2);
          drawWheelRow(ctx, label.slice(0, split), -12, 32, slope, center, wheelIcons[sec.type]);
          drawWheelRow(ctx, label.slice(split + 1), 16, 23, slope, center);
          ctx.restore();
        });
        ctx.restore();

        if (wheelCap.naturalWidth) {
          ctx.save();
          const cap = r * .21;
          ctx.shadowColor = '#57210b99';
          ctx.shadowBlur = r * .03;
          ctx.shadowOffsetY = r * .015;
          ctx.drawImage(wheelCap, r - cap, r - cap, cap * 2, cap * 2);
          ctx.restore();
        }
      }

      new ResizeObserver(drawFortuneWheel).observe(wheelCanvas);
      window.addEventListener('resize', drawFortuneWheel);

      function updateWheelBtnState() {
        const now = Date.now();
        const lastSpin = state.boosts.lastFreeWheelSpinTime || 0;
        const isFree = (now - lastSpin) >= (24 * 3600 * 1000);

        const wheelDot = document.getElementById('wheel-badge-dot');
        if (wheelDot) {
          wheelDot.style.display = isFree ? 'block' : 'none';
        }

        const label = isFree ? TT('wheel.spinFree', 'Spin for free') : TT('wheel.spinAd', 'Spin for an ad');
        if (spinWheelBtnText.textContent !== label || !spinWheelBtnText.firstElementChild) {
          const icon = isFree ? artIcon('ui', 'star', 26) : '<span class="wheel-play" aria-hidden="true"></span>';
          spinWheelBtnText.innerHTML = icon + label;
        }
      }

      function executeWheelSpin() {
        if (isWheelSpinning) return;
        isWheelSpinning = true;
        btnSpinWheel.disabled = true;

        // Расчёт выигрышного сектора (индекс 7 — Звезда: 5% шанс, остальные равномерно)
        let targetIndex = 0;
        const rnd = Math.random();
        if (rnd < 0.05) {
          targetIndex = 7; // Звезда
        } else if (rnd < 0.20) {
          targetIndex = 3; // Сахар x3
        } else {
          const normalPool = [0, 1, 2, 4, 5, 6];
          targetIndex = normalPool[Math.floor(Math.random() * normalPool.length)];
        }

        const numSectors = WHEEL_SECTORS.length;
        const sectorAngleDeg = 360 / numSectors;
        const extraTurns = 7 + Math.floor(Math.random() * 2);
        const targetDeg = (360 - (targetIndex * sectorAngleDeg) - (sectorAngleDeg / 2)) - 90;
        const finalRotation = wheelCurrentRotation + (extraTurns * 360) + ((targetDeg - (wheelCurrentRotation % 360) + 360) % 360);

        wheelCurrentRotation = finalRotation;
        wheelCanvas.style.transform = `rotate(${finalRotation}deg)`;

        SoundFX.playBuy(state.settings.soundMuted);

        // Мягкая реалистичная физика стрелки с плавным затуханием
        const arrowEl = document.querySelector('.wheel-arrow-pointer');
        const spinStartTime = performance.now();
        const spinDuration = 5300;
        let ratchetTimer = null;

        const triggerRatchetTick = () => {
          if (!isWheelSpinning) return;
          const elapsed = performance.now() - spinStartTime;
          if (elapsed >= spinDuration) return;

          SoundFX.playClick(state.settings.soundMuted);

          const progress = Math.min(1, elapsed / spinDuration);

          if (arrowEl) {
            // Мягкое отклонение: 9-10° на скорости и деликатные 3-5° на финише
            const angle = progress < 0.7 
              ? (8 + (1 - progress) * 3) 
              : Math.max(3, (1 - progress) * 12);
            
            arrowEl.style.transform = `translateX(-50%) rotate(${angle.toFixed(1)}deg)`;

            const returnDelay = progress < 0.7 ? 35 : 75;
            setTimeout(() => {
              if (arrowEl) {
                arrowEl.style.transform = 'translateX(-50%) rotate(0deg)';
              }
            }, returnDelay);
          }

          // Плавное нарастание интервала тиков без резких перепадов
          const nextDelay = 45 + Math.pow(progress, 2.8) * 620;
          ratchetTimer = setTimeout(triggerRatchetTick, nextDelay);
        };

        triggerRatchetTick();

        setTimeout(() => {
          if (ratchetTimer) clearTimeout(ratchetTimer);
          isWheelSpinning = false;
          btnSpinWheel.disabled = false;

          // Финальная мягкая фиксация с микро-колебанием в 1.5 градуса
          wheelCanvas.style.transform = `rotate(${finalRotation}deg)`;
          if (arrowEl) {
            arrowEl.style.transform = 'translateX(-50%) rotate(-1.5deg)';
            setTimeout(() => {
              if (arrowEl) arrowEl.style.transform = 'translateX(-50%) rotate(0deg)';
            }, 150);
          }

          const prize = WHEEL_SECTORS[targetIndex];
          let claimCallback = null;

          if (prize.type === 'fish') {
            boxRewardIcon.innerHTML = getFishIconSvg(48);
            boxRewardTitle.textContent = TT('wheel.prizeTitle', 'Wheel of Fortune prize!');
            boxRewardDesc.textContent = TT('wheel.fishDesc', 'The arrow landed on a golden scale for rare Shop artifacts!');
            boxRewardBadgeIcon.innerHTML = getFishIconSvg(24);
            boxRewardAmount.textContent = T('wheel.fishAmount', { n: prize.val }, '+{n} Golden Fish');
            claimCallback = () => {
              state.meta.fish += prize.val; state.stats.fishCaught = (state.stats.fishCaught || 0) + prize.val;
            };
          } else if (prize.type === 'yarn') {
            boxRewardIcon.innerHTML = getYarnIconSvg(48);
            boxRewardTitle.textContent = TT('wheel.prizeTitle', 'Wheel of Fortune prize!');
            boxRewardDesc.textContent = TT('wheel.yarnDesc', 'Cozy emerald yarn balls for stylish outfits and chef hats!');
            boxRewardBadgeIcon.innerHTML = getYarnIconSvg(24);
            boxRewardAmount.textContent = T('wheel.yarnAmount', { n: prize.val }, '+{n} Yarn Balls');
            claimCallback = () => {
              state.meta.yarn += prize.val;
            };
          } else if (prize.type === 'star') {
            boxRewardIcon.innerHTML = getSvgIcon('star', 48);
            boxRewardTitle.textContent = TT('wheel.starTitle', 'Royal jackpot!');
            boxRewardDesc.textContent = TT('wheel.starDesc', 'Incredible luck! The wheel gifted a rarest permanent Michelin Star!');
            boxRewardBadgeIcon.innerHTML = getSvgIcon('star', 24);
            boxRewardAmount.textContent = T('wheel.starAmount', { n: prize.val }, '+{n} Michelin Star');
            claimCallback = () => {
              state.meta.stars += prize.val;
              state.meta.lifetimeStars += prize.val;
            };
          } else if (prize.type === 'sugar') {
            boxRewardIcon.innerHTML = getSvgIcon('lightning', 48);
            boxRewardTitle.textContent = TT('wheel.sugarTitle', 'Sugar Rush!');
            boxRewardDesc.textContent = TT('wheel.sugarDesc', 'A huge burst of energy! All bakers’ income is tripled for 30 seconds!');
            boxRewardBadgeIcon.innerHTML = getSvgIcon('lightning', 24);
            boxRewardAmount.textContent = TT('wheel.sugarAmount', 'Baking x3 for 30 seconds!');
            claimCallback = () => {
              state.boosts.sugarRushExpiresAt = Date.now() + (prize.val * 1000);
            };
          } else if (prize.type === 'cookies') {
            const currentCps = calculateTotalRate(state);
            const clickPower = getClickPower(state);
            const reward = currentCps > 0 ? (currentCps * prize.val) : (clickPower * (prize.val / 5));
            boxRewardIcon.innerHTML = getSvgIcon('cookie', 48);
            boxRewardTitle.textContent = TT('wheel.prizeTitle', 'Wheel of Fortune prize!');
            boxRewardDesc.textContent = T('wheel.cookiesDesc', { n: prize.val }, 'A hot baking payout straight from the ovens for a full {n} seconds of income!');
            boxRewardBadgeIcon.innerHTML = getSvgIcon('cookie', 24);
            boxRewardAmount.textContent = T('wheel.cookiesAmount', { n: formatNumber(reward) }, '+{n} cookies');
            claimCallback = () => {
              state.run.cookies += reward;
              state.run.lifetimeCookiesRun += reward;
              state.stats.totalCookiesAllTime += reward;
            };
          }

          modalWheel.classList.add('hidden');
          modalBoxReward.classList.remove('hidden');
          SoundFX.playFever(state.settings.soundMuted);

          btnClaimBoxReward.onclick = () => {
            if (claimCallback) claimCallback();
            modalBoxReward.classList.add('hidden');

            const rootRect = appRoot.getBoundingClientRect();
            triggerConfetti(rootRect.width / 2, rootRect.height / 2);

            SoundFX.playBuy(state.settings.soundMuted);
            saveToLocal(state);
            renderStaticUI();
            updateWheelBtnState();
          };
        }, 5400);
      }

      if (btnOpenWheel) {
        btnOpenWheel.addEventListener('click', () => {
          setSource(wheelCap, artUrl('ui', 'wheel_center_cap'));
          for (const [type, image] of Object.entries(wheelIcons)) setSource(image, artUrl('ui', type));
          setSource(modalWheel.querySelector('.wheel-arrow-pointer'), artUrl('objects', 'wheel_pointer'));
          setSource(modalWheel.querySelector('.wheel-frame'), artUrl('objects', 'wheel_frame'));
          updateWheelBtnState();
          modalWheel.classList.remove('hidden');
          drawFortuneWheel();
        });
      }

      if (btnCloseWheel) {
        btnCloseWheel.addEventListener('click', () => {
          if (!isWheelSpinning) modalWheel.classList.add('hidden');
        });
      }

      if (btnSpinWheel) {
        btnSpinWheel.addEventListener('click', () => {
          if (isWheelSpinning) return;
          const now = Date.now();
          const lastSpin = state.boosts.lastFreeWheelSpinTime || 0;
          const isFree = (now - lastSpin) >= (24 * 3600 * 1000);

          if (isFree) {
            state.boosts.lastFreeWheelSpinTime = now;
            saveToLocal(state);
            executeWheelSpin();
          } else {
            showRewardedAd(() => {
              executeWheelSpin();
            });
          }
        });
      }
      let rainbowBubblesLeft = 0;

      function triggerRandomOrder(force = false) {
        if (state.boosts?.activeOrder) {
          if (force) {
            cancelActiveOrder();
          } else {
            return;
          }
        }

        const currentRate = Math.max(20, calculateTotalRate(state));
        const rand = Math.random();
        let diff = 'easy';
        let mult = 1.35;
        let dur = 35;
        let rewardFish = 0;
        let rewardCookiesSec = 45; // 45 сек текущего дохода
        let buffMult = 2.0;
        let buffDur = 15;

        if (rand < 0.55) {
          // Легкий: разгон на +30–50%
          diff = 'easy';
          mult = 1.30 + Math.random() * 0.20;
          dur = 35;
          rewardFish = 0;
          rewardCookiesSec = 45;
          buffMult = 2.0;
          buffDur = 15;
        } else if (rand < 0.85) {
          // Средний: разгон на +60–90%
          diff = 'medium';
          mult = 1.60 + Math.random() * 0.30;
          dur = 45;
          rewardFish = 0;
          rewardCookiesSec = 80;
          buffMult = 2.5;
          buffDur = 20;
        } else {
          // Королевский: разгон в 2–2.5 раза
          diff = 'hard';
          mult = 2.0 + Math.random() * 0.50;
          dur = 60;
          rewardFish = 1;
          rewardCookiesSec = 140;
          buffMult = 4.0;
          buffDur = 25;
        }

        // «Бабочка бариста»: +15% времени на срочные контракты
        const contractTimeBonus = (typeof getWardrobeEffect === 'function') ? getWardrobeEffect(state, 'contractTimeBonus') : 0;
        const finalDur = Math.round(dur * (1 + contractTimeBonus));

        state.boosts.activeOrder = {
          diff: diff,
          targetRate: Math.ceil(currentRate * mult),
          initialRate: currentRate,
          duration: finalDur,
          timeLeft: finalDur,
          rewardFish: rewardFish,
          rewardCookies: Math.floor(currentRate * rewardCookiesSec),
          buffMult: buffMult,
          buffDur: buffDur
        };

        renderOrderBadge();
      }

      function renderOrderBadge() {
        let badge = document.getElementById('urgent-order-badge');
        if (!badge) {
          badge = document.createElement('button');
          badge.id = 'urgent-order-badge';
          badge.dataset.i18nTitle = 'order.title';
          badge.title = TT('order.title', 'Urgent contract!');
          badge.className = 'urgent-order-badge';
          badge.innerHTML = `
            ${getSvgIcon('scroll', 80)}
            <span class="order-alert-dot"></span>
            <span class="order-mini-timer">
              <span id="order-mini-fill" class="order-mini-fill"></span>
            </span>
          `;
          badge.addEventListener('click', (e) => {
            e.stopPropagation();
            openOrderModal();
          });
          document.querySelector('.side-widgets-stack').appendChild(badge);
        }
        updateOrderUI();
      }

      function updateOrderUI() {
        const ord = state.boosts?.activeOrder;
        if (!ord) return;

        const fill = document.getElementById('order-mini-fill');
        if (fill && ord.duration > 0) {
          fill.style.width = `${Math.max(0, (ord.timeLeft / ord.duration) * 100)}%`;
        }

        const modalLiveRate = document.getElementById('order-modal-live-rate');
        const modalLiveTime = document.getElementById('order-modal-live-time');
        const currentRate = calculateTotalRate(state);

        if (modalLiveRate) {
          modalLiveRate.textContent = `${formatNumber(currentRate)}${TT('common.perSec', '/s')}`;
          modalLiveRate.style.color = currentRate >= ord.targetRate ? '#10b981' : '#b45309';
        }
        if (modalLiveTime) {
          modalLiveTime.textContent = `${Math.ceil(Math.max(0, ord.timeLeft))} ${TT('common.sec', 'sec')}`;
        }

        // Если цель достигнута — завершаем и сразу выходим
        if (currentRate >= ord.targetRate) {
          completeActiveOrder();
          return;
        }
      }

      function openOrderModal() {
        const ord = state.boosts.activeOrder;
        if (!ord) return;

        const currentRate = calculateTotalRate(state);
        const diffLabels = {
          easy: '<span class="order-difficulty-pill diff-easy">' + TT('order.diffEasy', 'Easy order') + '</span>',
          medium: '<span class="order-difficulty-pill diff-medium">' + TT('order.diffMedium', 'Special order') + '</span>',
          hard: '<span class="order-difficulty-pill diff-hard">' + TT('order.diffHard', 'Royal challenge') + '</span>'
        };

        const overlay = document.createElement('div');
        overlay.id = 'order-modal-overlay';
        overlay.className = 'modal-backdrop';
        overlay.style.zIndex = '999';

        overlay.innerHTML = `
          <div class="order-modal-card">
            <div class="order-heading">
              ${getSvgIcon('scroll', 46)}
              ${diffLabels[ord.diff]}
            </div>
            <div style="font-size:1.15rem; font-weight:900; color:#1e293b;">${TT('order.title', 'Urgent contract!')}</div>
            <div style="font-size:0.85rem; color:#475569; line-height:1.4;">
              ${TT('order.goal', 'Boost the kitchen to the target baking rate by buying bakers and upgrades:')}
            </div>
            
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:10px; display:flex; justify-content:space-around;">
              <div>
                <div style="font-size:0.75rem; color:#64748b;">${TT('order.now', 'Now:')}</div>
                <div id="order-modal-live-rate" style="font-weight:900; font-size:1rem; color:#b45309;">${formatNumber(currentRate)}${TT('common.perSec', '/s')}</div>
              </div>
              <div style="border-left:1px solid #cbd5e1;"></div>
              <div>
                <div style="font-size:0.75rem; color:#64748b;">${TT('order.need', 'Needed:')}</div>
                <div style="font-weight:900; font-size:1rem; color:#059669;">${formatNumber(ord.targetRate)}${TT('common.perSec', '/s')}</div>
              </div>
            </div>

            <div style="font-size:0.8rem; font-weight:700; color:#64748b;">
              ${TT('order.timeLeft', 'Time left:')} <span id="order-modal-live-time" style="color:#ef4444;">${Math.ceil(ord.timeLeft)} ${TT('common.sec', 'sec')}</span>
            </div>

            <div style="font-size:0.78rem; color:#64748b; background:#f8fafc; border:1.5px dashed #cbd5e1; padding:8px 12px; border-radius:12px; text-align:left; display:flex; flex-direction:column; gap:3px;">
              <div style="font-weight:800; color:#334155; display:flex; align-items:center; gap:5px;">
                ${getSvgIcon('lock', 14)}
                <span>${TT('order.rewardHeader', 'Reward on completion:')}</span>
              </div>
              <div style="color:#475569; font-weight:700; display:flex; align-items:center; gap:4px;">
                ${getSvgIcon('cookie', 14)}
                <span>${T('order.rewardCookies', { n: formatNumber(ord.rewardCookies) }, '+{n} cookies')}</span>
              </div>
              <div style="color:#0284c7; font-weight:700; display:flex; align-items:center; gap:4px;">
                ${getSvgIcon('lightning', 14)}
                <span>${T('order.rewardBuff', { m: ord.buffMult, d: ord.buffDur || 15 }, 'Baking x{m} for {d}s')}</span>
              </div>
              ${ord.rewardFish > 0 ? `
                <div style="color:#b45309; font-weight:800; display:flex; align-items:center; gap:4px;">
                  ${getFishIconSvg(15)}                   <span>${T('order.rewardFish', { n: ord.rewardFish }, '+{n} Golden Fish')}</span>
                </div>
              ` : ''}
            </div>

            <button id="btn-close-order-modal" style="background: linear-gradient(180deg, #f59e0b, #d97706); color:#fff; border:none; padding:11px; border-radius:12px; font-weight:900; font-size:0.9rem; cursor:pointer; box-shadow:0 3px 10px rgba(217,119,6,0.3);">
              ${TT('order.accept', 'Accept the challenge!')}
            </button>
          </div>
        `;

        overlay.querySelector('#btn-close-order-modal').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) overlay.remove();
        });

        document.body.appendChild(overlay);
      }

      function completeActiveOrder() {
        const ord = state.boosts?.activeOrder;
        if (!ord) return;

        const fishGained = Number(ord.rewardFish) || 0;
        const cookiesGained = Number(ord.rewardCookies) || 0;
        const buffMult = Number(ord.buffMult) || 2.0;
        const buffDur = Number(ord.buffDur) || 20;

        if (fishGained > 0) { state.meta.fish = (state.meta.fish || 0) + fishGained; state.stats.fishCaught = (state.stats.fishCaught || 0) + fishGained; }
        state.run.cookies = (state.run.cookies || 0) + cookiesGained;
        state.stats.totalCookiesAllTime = (state.stats.totalCookiesAllTime || 0) + cookiesGained;

        state.boosts.orderRushMultiplier = buffMult;
        state.boosts.orderRushTimer = buffDur;

        state.boosts.activeOrder = null;
        state.boosts.nextOrderCooldown = 150 + Math.random() * 120;

        document.getElementById('urgent-order-badge')?.remove();
        document.getElementById('order-modal-overlay')?.remove();

        try {
          SoundFX.playBuy(state.settings?.soundMuted);
        } catch (e) {}

        saveToLocal(state);

        if (typeof renderStaticUI === 'function') renderStaticUI();
        else if (typeof updateUI === 'function') updateUI();

        showOrderCompleteScreen(fishGained, cookiesGained, buffMult, buffDur);
      }

      function showOrderCompleteScreen(rewardFish, rewardCookies, buffMult, buffDur) {
        const existing = document.getElementById('order-complete-modal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'order-complete-modal';
        overlay.className = 'order-complete-overlay';

        overlay.innerHTML = `
          <div class="order-complete-card">
            <div style="filter: drop-shadow(0 4px 12px rgba(245,158,11,0.35));">${getSvgIcon('scroll', 72)}</div>
            <div style="font-size: 1.35rem; font-weight: 900; color: #1e293b;">${TT('order.closedTitle', 'Contract closed!')}</div>
            <div style="font-size: 0.86rem; color: #64748b; line-height: 1.4;">
              ${TT('order.closedText', 'Great kitchen boost! Your well-earned payout:')}
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px; width: 100%; margin: 4px 0;">
              <div class="order-reward-badge-pill" style="background: #fffbeb; border-color: #fde68a; color: #b45309;">
                ${getSvgIcon('cookie', 18)}
                <span>${T('order.rewardCookies', { n: formatNumber(rewardCookies) }, '+{n} cookies')}</span>
              </div>
              <div class="order-reward-badge-pill" style="background: #f0fdf4; border-color: #86efac; color: #166534;">
                ${getSvgIcon('lightning', 18)}
                <span>${T('order.closedBuff', { m: buffMult, d: buffDur }, 'Baking x{m} for {d}s!')}</span>
              </div>
              ${rewardFish > 0 ? `
                <div class="order-reward-badge-pill" style="background: #fefce8; border-color: #facc15; color: #854d0e;">
                  <span>+${rewardFish}</span>
                  ${getFishIconSvg(18)}
                  <span>${TT('order.closedFish', 'Golden Fish')}</span>
                </div>
              ` : ''}
            </div>

            <button id="btn-claim-order-reward" style="width: 100%; padding: 12px; background: linear-gradient(180deg, #f59e0b, #d97706); color: #ffffff; font-weight: 900; font-size: 1rem; border: none; border-radius: 14px; box-shadow: 0 4px 14px rgba(217,119,6,0.35); cursor: pointer;">
              ${TT('order.claim', 'Claim the reward!')}
            </button>
          </div>
        `;

        overlay.querySelector('#btn-claim-order-reward').addEventListener('click', () => {
          overlay.remove();
          SoundFX.playClick(state.settings?.soundMuted);
        });

        document.body.appendChild(overlay);
      }

      function cancelActiveOrder() {
        state.boosts.activeOrder = null;
        state.boosts.nextOrderCooldown = 120 + Math.random() * 60;
        document.getElementById('urgent-order-badge')?.remove();
        document.getElementById('order-modal-overlay')?.remove();
      }

      function startRainbowBubbleGame() {
        rainbowBubblesLeft = 5;
        for (let i = 0; i < 5; i++) {
          setTimeout(() => {
            const bubble = document.createElement('div');
            bubble.className = 'rainbow-bubble-target';
            bubble.style.left = 'calc((100% - 48px) * ' + Math.random() + ')';
            bubble.innerHTML = getSvgIcon('bubble', 32);

            const onPop = (e) => {
              e.stopPropagation();
              e.preventDefault();
              bubble.remove();
              rainbowBubblesLeft--;
              SoundFX.playClick(state.settings?.soundMuted);
              if (rainbowBubblesLeft <= 0) {
                // «Неоновый ошейник»: x2 награда за радужные пузыри
                const bubbleMult = (typeof getWardrobeEffect === 'function')
                  ? (1 + (getWardrobeEffect(state, 'bubbleRewardMult') || 0))
                  : 1;
                state.meta.yarn += 1 * bubbleMult;
                const rewardCookies = Math.max(1000, calculateTotalRate(state) * 1800 * bubbleMult);
                state.run.cookies += rewardCookies;
                state.stats.totalCookiesAllTime += rewardCookies;
                showGenericToast(getYarnIconSvg(20), TT('bubble.toastBadge', 'Rainbow magic!'), TT('bubble.toastTitle', 'All bubbles popped!'), `+1 ${getYarnIconSvg(16)} +${formatNumber(rewardCookies)} ${getSvgIcon('cookie', 16)}`);
                saveToLocal(state);
                renderStaticUI();
              }
            };

            bubble.addEventListener('pointerdown', onPop);
            bonusLayer.appendChild(bubble);
            setTimeout(() => bubble.remove(), 6000);
          }, i * 350);
        }
      }

      let activeFlyingFish = null;

      function getNextFishIntervalSec() {
        const bellLvl = state.meta?.shop?.catBell || 0;
        // Перк «Рыбный магнит»: рыбка появляется чаще (по +12% к частоте за уровень)
        const magnetLvl = state.meta?.perks?.fish_magnet || 0;
        const baseInterval = 60 + Math.random() * 30;
        const withBell = Math.max(45, baseInterval - bellLvl * 3);
        return withBell / (1 + magnetLvl * 0.12);
      }

      const bonusLayer = appRoot.querySelector('.bonus-layer');

      let nextFishSpawnTimestamp = Date.now() + 1000 * getNextFishIntervalSec();
      function spawnFlyingFish() {
        if (activeFlyingFish && activeFlyingFish.parentNode) {
          activeFlyingFish.remove();
        }

        const isRainbow = Math.random() < 0.05;
        const fish = document.createElement('div');
        fish.className = 'flying-fish-entity' + (isRainbow ? ' rainbow-fish' : '');
        fish.innerHTML = artIcon('ui', 'fish', 48);
        if (isRainbow) {
          fish.style.filter = 'drop-shadow(0 0 10px #ec4899) drop-shadow(0 0 16px #06b6d4)';
        }

        const fromLeft = Math.random() > 0.5;
        const altitude = Math.random();
        if (!fromLeft) fish.style.transform = 'scaleX(-1)';

        bonusLayer.appendChild(fish);
        activeFlyingFish = fish;

        const startTime = performance.now();
        // Перк «Рыбный магнит»: рыбка летит на 25% медленнее за уровень (легче поймать)
        const magnetSlow = 1 + (state.meta?.perks?.fish_magnet || 0) * 0.25;
        const duration = 5000 * magnetSlow;
        let animationFrameId = null;
        let lastSparkleTime = 0;

        function moveFish(currTime) {
          const elapsed = currTime - startTime;
          const p = Math.min(1, elapsed / duration);
          const span = bonusLayer.clientWidth - fish.offsetWidth;
          const curX = span * (fromLeft ? p : 1 - p);
          const height = bonusLayer.clientHeight - fish.offsetHeight;
          const wave = Math.min(12, height / 2);
          const actualY = wave + altitude * (height - 2 * wave)
            + Math.sin(p * Math.PI * 4) * wave;

          fish.style.left = `${curX}px`;
          fish.style.top = `${actualY}px`;

          if (currTime - lastSparkleTime > 75) {
            lastSparkleTime = currTime;
            const sparkle = document.createElement('div');
            sparkle.className = 'fish-sparkle';
            const sparkleSize = 4 + Math.random() * 6;
            sparkle.style.width = `${sparkleSize}px`;
            sparkle.style.height = `${sparkleSize}px`;
            sparkle.style.left = `${curX + (fromLeft ? 4 : 40)}px`;
            sparkle.style.top = `${actualY + 16 + (Math.random() * 10 - 5)}px`;
            bonusLayer.appendChild(sparkle);
            setTimeout(() => {
              if (sparkle.parentNode) sparkle.remove();
            }, 450);
          }

          if (p < 1 && activeFlyingFish === fish) {
            animationFrameId = requestAnimationFrame(moveFish);
          } else {
            if (activeFlyingFish === fish) {
              fish.remove();
              activeFlyingFish = null;
            }
          }
        }
        animationFrameId = requestAnimationFrame(moveFish);

        const onCatch = (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (animationFrameId) cancelAnimationFrame(animationFrameId);
          if (fish.parentNode) fish.remove();
          activeFlyingFish = null;

          SoundFX.playFever(state.settings.soundMuted);

          const rect = fish.getBoundingClientRect();
          const rootRect = appRoot.getBoundingClientRect();
          triggerConfetti(rect.left - rootRect.left + 23, rect.top - rootRect.top + 23);

          boxRewardIcon.innerHTML = getSvgIcon('fish', 48);
          boxRewardTitle.textContent = TT('fish.caughtTitle', 'Golden catch!');
          boxRewardDesc.textContent = TT('fish.caughtDesc', 'A rare scaly beauty landed right in the paws!');
          boxRewardBadgeIcon.innerHTML = getFishIconSvg(24);
          boxRewardAmount.textContent = T('fish.caughtAmount', { n: 1 }, '+{n} Golden Fish');

          modalBoxReward.classList.remove('hidden');

          btnClaimBoxReward.onclick = () => {
            state.meta.fish += 1; state.stats.fishCaught = (state.stats.fishCaught || 0) + 1;
            modalBoxReward.classList.add('hidden');
            SoundFX.playBuy(state.settings.soundMuted);
            saveToLocal(state);
            renderStaticUI();
          };
        };

        fish.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (animationFrameId) cancelAnimationFrame(animationFrameId);

          const rect = fish.getBoundingClientRect();
          const rootRect = appRoot.getBoundingClientRect();
          triggerConfetti(rect.left - rootRect.left + 23, rect.top - rootRect.top + 23);

          if (fish.parentNode) fish.remove();
          activeFlyingFish = null;

          SoundFX.playFever(state.settings.soundMuted);

          if (isRainbow) {
            startRainbowBubbleGame();
            return;
          }

          let catchChance = 0.65;
          if (hasWardrobeUnlocked(state, 'devil_horns')) catchChance += 0.10;
          if (hasWardrobeUnlocked(state, 'gold_medal')) catchChance += 0.15;
          if (hasWardrobeUnlocked(state, 'star_pendant')) catchChance += 0.20;

          const isSuccess = Math.random() < catchChance;
          let claimCallback = null;

          if (isSuccess) {
            boxRewardIcon.innerHTML = getSvgIcon('fish', 48);
            boxRewardTitle.textContent = TT('fish.caughtTitle', 'Golden catch!');
            boxRewardDesc.textContent = TT('fish.caughtDesc', 'A rare scaly beauty landed right in the paws!');
            boxRewardBadgeIcon.innerHTML = getFishIconSvg(24);
            boxRewardAmount.textContent = T('fish.caughtAmount', { n: 1 }, '+{n} Golden Fish');

            claimCallback = () => {
              state.meta.fish += 1; state.stats.fishCaught = (state.stats.fishCaught || 0) + 1;
            };
          } else {
            const fallbackYarn = Math.random() < 0.4;
            if (fallbackYarn) {
              boxRewardIcon.innerHTML = getYarnIconSvg(48);
              boxRewardTitle.textContent = TT('fish.escapeTitle', 'The fish slipped away!');
              boxRewardDesc.textContent = TT('fish.escapeDesc', 'It flicked its tail and swam off, but dropped a yarn ball into the water!');
              boxRewardBadgeIcon.innerHTML = getYarnIconSvg(24);
              boxRewardAmount.textContent = T('fish.escapeAmount', { n: 1 }, '+{n} Yarn Ball');

              claimCallback = () => {
                state.meta.yarn += 1;
              };
            } else {
              const currentCps = calculateTotalRate(state);
              const rawConsolation = currentCps > 0 
                ? Math.min(currentCps * 90, Math.max(100, Math.floor(state.run.cookies * 0.08)))
                : getClickPower(state) * 30;
              const consolation = Math.max(50, Math.floor(rawConsolation));
              boxRewardIcon.innerHTML = getSvgIcon('cookie', 48);
              boxRewardTitle.textContent = TT('fish.lostTitle', 'The fish got away!');
              boxRewardDesc.textContent = TT('fish.lostDesc', 'It dove into the deep, but kicked up a basket of fresh cookies from the bottom!');
              boxRewardBadgeIcon.innerHTML = getSvgIcon('cookie', 24);
              boxRewardAmount.textContent = `+${formatNumber(consolation)}`;

              claimCallback = () => {
                state.run.cookies += consolation;
                state.run.lifetimeCookiesRun += consolation;
                state.stats.totalCookiesAllTime += consolation;
              };
            }
          }

          modalBoxReward.classList.remove('hidden');

          btnClaimBoxReward.onclick = () => {
            if (claimCallback) claimCallback();
            modalBoxReward.classList.add('hidden');
            SoundFX.playBuy(state.settings.soundMuted);
            saveToLocal(state);
            renderStaticUI();
          };
        });
      }

      const mysteryBoxEl = document.getElementById('mystery-box');
      const boxTapsLeftEl = document.getElementById('box-taps-left');
      const modalBoxReward = document.getElementById('modal-box-reward');
      const boxRewardIcon = document.getElementById('box-reward-icon');
      const boxRewardTitle = document.getElementById('box-reward-title');
      const boxRewardDesc = document.getElementById('box-reward-desc');
      const boxRewardBadgeIcon = document.getElementById('box-reward-badge-icon');
      const boxRewardAmount = document.getElementById('box-reward-amount');
      const btnClaimBoxReward = document.getElementById('btn-claim-box-reward');

      let boxTapsRemaining = 3;
      let boxDespawnTimeout = null;

      function getNextBoxIntervalSec() {
        const base = 90 + Math.random() * 50; // 90–140 сек
        // «Бубенчик на ленточке»: +20% к частоте посылок-сюрпризов
        const rateBonus = (typeof getWardrobeEffect === 'function') ? getWardrobeEffect(state, 'boxSpawnRateBonus') : 0;
        return Math.max(30, base / (1 + rateBonus));
      }

      let nextBoxSpawnTimestamp = Date.now() + 1000 * getNextBoxIntervalSec();

      function triggerConfetti(centerX, centerY) {
        const colors = ['#FF5722', '#FF9800', '#FFD54F', '#10B981', '#E91E63', '#9C27B0'];
        for (let i = 0; i < 24; i++) {
          const confetti = document.createElement('div');
          confetti.className = 'confetti-piece';
          confetti.style.left = `${centerX}px`;
          confetti.style.top = `${centerY}px`;
          confetti.style.background = colors[Math.floor(Math.random() * colors.length)];

          const angle = Math.random() * Math.PI * 2;
          const distance = 40 + Math.random() * 90;
          const dx = Math.cos(angle) * distance;
          const dy = Math.sin(angle) * distance - 20;
          const rot = `${Math.floor(Math.random() * 720 - 360)}deg`;

          confetti.style.setProperty('--dx', `${dx}px`);
          confetti.style.setProperty('--dy', `${dy}px`);
          confetti.style.setProperty('--rot', rot);

          appRoot.appendChild(confetti);
          setTimeout(() => {
            if (confetti.parentNode) confetti.remove();
          }, 650);
        }
      }

      function hideMysteryBox() {
        if (boxDespawnTimeout) {
          clearTimeout(boxDespawnTimeout);
          boxDespawnTimeout = null;
        }
        mysteryBoxEl.classList.add('hidden');
        mysteryBoxEl.classList.remove('shake');
        nextBoxSpawnTimestamp = Date.now() + 1000 * getNextBoxIntervalSec();
      }

      function spawnSurpriseBox() {
        if (!mysteryBoxEl) return;
        if (!mysteryBoxEl.classList.contains('hidden')) return;

        setSource(mysteryBoxEl.querySelector('.parcel-art'), artUrl('objects', 'mystery_box'));
        boxTapsRemaining = 3;
        boxTapsLeftEl.textContent = '3';

        mysteryBoxEl.classList.remove('hidden');

        boxDespawnTimeout = setTimeout(() => {
          hideMysteryBox();
        }, 20000); // 20 сек
      }

      let sugarRushExpiresAt = 0;

      function openMysteryBoxReward() {
        const rect = mysteryBoxEl.getBoundingClientRect();
        const rootRect = appRoot.getBoundingClientRect();
        triggerConfetti(rect.left - rootRect.left + 27, rect.top - rootRect.top + 27);

        hideMysteryBox();
        SoundFX.playFever(state.settings.soundMuted);
        /* Достижение «Открыватель сюрпризов» считает именно открытые посылки */
        state.stats.boxesCaught = (state.stats.boxesCaught || 0) + 1;

        const roll = Math.random();
        let claimCallback = null;

        if (roll < 0.50) {
          // 50%: Щедрый мешок муки (350–500 сек текущего пассивного дохода)
          const currentCps = calculateTotalRate(state);
          const currentClick = getClickPower(state);
          const secondsYield = 350 + Math.random() * 150;
          const prize = currentCps > 0
            ? Math.max(300, Math.floor(currentCps * secondsYield))
            : Math.max(100, currentClick * 80);

          boxRewardIcon.innerHTML = getSvgIcon('cookie', 48);
          boxRewardTitle.textContent = TT('box.cashTitle', 'Bakery jackpot!');
          boxRewardDesc.textContent = TT('box.cashDesc', 'The box held a select stash of premium flour from the chef!');
          boxRewardBadgeIcon.innerHTML = getSvgIcon('cookie', 22);
          boxRewardAmount.textContent = T('box.cashAmount', { n: formatNumber(prize) }, '+{n} cookies');

          claimCallback = () => {
            state.run.cookies += prize;
            state.run.lifetimeCookiesRun += prize;
            state.stats.totalCookiesAllTime += prize;
          };
        } else if (roll < 0.75) {
          // 25%: Клубки мастерицы (2-4 шт. зелёной пряжи)
          const yarnCount = 2 + Math.floor(Math.random() * 3);

          boxRewardIcon.innerHTML = getYarnIconSvg(48);
          boxRewardTitle.textContent = TT('box.yarnTitle', 'Yarn for the chef!');
          boxRewardDesc.textContent = TT('box.yarnDesc', 'Soft balls of emerald yarn for new outfits and headwear!');
          boxRewardBadgeIcon.innerHTML = getYarnIconSvg(22);
          boxRewardAmount.textContent = T('box.yarnAmount', { n: yarnCount }, '+{n} yarn balls');

          claimCallback = () => {
            state.meta.yarn += yarnCount;
          };
        } else if (roll < 0.90) {
          // 15%: Сахарный раж (доход x3 на 20 сек)
          boxRewardIcon.innerHTML = getSvgIcon('lightning', 48);
          boxRewardTitle.textContent = TT('box.sugarTitle', 'Sugar Rush!');
          boxRewardDesc.textContent = TT('box.sugarDesc', 'The pastry chefs hit culinary ecstasy! The whole bakery’s baking is tripled for 20 seconds!');
          boxRewardBadgeIcon.innerHTML = getSvgIcon('lightning', 22);
          boxRewardAmount.textContent = TT('box.sugarAmount', 'Baking x3 for 20 seconds!');

          claimCallback = () => {
            state.boosts.sugarRushExpiresAt = Date.now() + 20000;
            saveToLocal(state);
            renderStaticUI();
          };
        } else {
          // 10%: Золотая чешуйка (1 Золотая рыбка)
          boxRewardIcon.innerHTML = getFishIconSvg(48);
          boxRewardTitle.textContent = TT('box.fishTitle', 'Rare catch!');
          boxRewardDesc.textContent = TT('box.fishDesc', 'At the very bottom of the box glimmers a precious golden fish for the Rarities Shop!');
          boxRewardBadgeIcon.innerHTML = getFishIconSvg(22);
          boxRewardAmount.textContent = T('box.fishAmount', { n: 1 }, '+{n} Golden Fish');

          claimCallback = () => {
            state.meta.fish += 1; state.stats.fishCaught = (state.stats.fishCaught || 0) + 1;
          };
        }

        modalBoxReward.classList.remove('hidden');

        btnClaimBoxReward.onclick = () => {
          if (claimCallback) claimCallback();
          modalBoxReward.classList.add('hidden');
          SoundFX.playBuy(state.settings.soundMuted);
          saveToLocal(state);
          renderStaticUI();
        };
      }

      mysteryBoxEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();

        boxTapsRemaining--;
        mysteryBoxEl.classList.remove('shake');
        void mysteryBoxEl.offsetWidth;
        mysteryBoxEl.classList.add('shake');

        SoundFX.playClick(state.settings.soundMuted);
        boxTapsLeftEl.textContent = String(boxTapsRemaining);

        if (boxTapsRemaining <= 0) {
          openMysteryBoxReward();
        }
      });
      /* Обработчиков DevTools больше нет: пульт разработчика удалён из сборки */
      /* Навигация по вкладкам */
      tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          tabButtons.forEach((b) => b.classList.remove('active'));
          Object.values(tabPanes).forEach((pane) => pane.classList.remove('active'));

          btn.classList.add('active');
          const tabKey = btn.dataset.tab;
          if (tabKey !== activeTabId) tabPanes[tabKey].parentElement.scrollTop = 0;
          activeTabId = tabKey;

          if (tabPanes[tabKey]) {
            tabPanes[tabKey].classList.add('active');
          }

          if (tabKey === 'generators') {
            batchContainer.classList.remove('invisible');
          } else {
            batchContainer.classList.add('invisible');
          }

          if (tabKey === 'prestige' && !state.tutorials.prestigeSeen) {
            showTutorial(
              getSvgIcon('star', 48),
              `${getSvgIcon('star', 22)} ${TT('prestige.tutTitle', 'A new bakery branch!')}`,
              TT('prestige.tutText', 'Moving resets your hired bakers, but rewards you with permanent Michelin Stars. Each star permanently adds +1 to base click and raises bakery passive income by +25%!'),
              TT('prestige.tutOk', 'Got it!'),
              () => {
                state.tutorials.prestigeSeen = true;
                saveToLocal(state);
              }
            );
          } else if (tabKey === 'shop' && !state.tutorials.shopSeen) {
            showTutorial(
              getFishIconSvg(48),
              `${getFishIconSvg(22)} ${TT('shop.tutTitle', 'Rarities Shop!')}`,
              TT('shop.tutText', 'Here you can trade caught golden fish for permanent upgrades to Fever speed, click power and help from loyal bakers!'),
              TT('shop.tutOk', 'Great!'),
              () => {
                state.tutorials.shopSeen = true;
                saveToLocal(state);
              }
            );
          } else if (tabKey === 'wardrobe' && !state.tutorials.wardrobeSeen) {
            showTutorial(
              getYarnIconSvg(48),
              `${getYarnIconSvg(22)} ${TT('wardrobe.tutTitle', 'Chef Wardrobe!')}`,
              TT('wardrobe.tutText', 'Here you can spend green yarn balls on stylish headwear and neck accessories. Every bonus is permanent from the moment it is unlocked, so dress the cat however you like!'),
              TT('wardrobe.tutOk', 'Beautiful!'),
              () => {
                state.tutorials.wardrobeSeen = true;
                saveToLocal(state);
              }
            );
          }

          renderStaticUI();
        });
      });

      batchButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          batchButtons.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          currentBatchMode = btn.dataset.batch;
          renderGeneratorsList();
        });
      });


      /* === Мур-комбо / Ультра-Выпечка (Патч 3.2.11) ===
         Каждый клик даёт прогресс (порог спама убран), скорость серии плавно
         поднимает множитель набора до x2.8, после клика 1.0 с полоска не убывает,
         а рендер идёт только через transform: scaleX в requestAnimationFrame. */
      const PURR_BASE_GAIN = 6.5;        // % за один клик при спокойном темпе (~1 клик/сек)
      const PURR_TAP_WINDOW = 1200;      // мс: скользящее окно подсчёта темпа кликов
      const PURR_MAX_SPEED_MULT = 2.8;   // потолок ускорения набора
      const PURR_GRACE_SEC = 1.0;        // сек после клика, когда полоска не убывает
      const PURR_DECAY_PER_SEC = 8;      // %/сек: плавный спад после grace-периода
      const PURR_ULTRA_DURATION = 10;    // сек: длительность Ультра-Выпечки

      /* Целевая скорость набора по числу кликов за последние 1.2 сек: 1.0 → 2.8 */
      function getPurrSpeedTarget(now) {
        while (purrComboTapTimes.length && now - purrComboTapTimes[0] > PURR_TAP_WINDOW) purrComboTapTimes.shift();
        const cnt = purrComboTapTimes.length;
        if (cnt <= 1) return 1;
        const k = Math.min(1, (cnt - 1) / 9);
        return 1 + k * (PURR_MAX_SPEED_MULT - 1);
      }

      function registerPurrTap() {
        if (ultraBakeActive) return;
        const now = performance.now();
        purrComboTapTimes.push(now);
        const targetMult = getPurrSpeedTarget(now);
        purrSpeedMult += (targetMult - purrSpeedMult) * 0.6;
        if (purrSpeedMult < 1) purrSpeedMult = 1;
        const gain = PURR_BASE_GAIN * purrSpeedMult;
        purrComboGraceLeft = PURR_GRACE_SEC;
        purrComboValue = Math.min(100, purrComboValue + gain);
        updatePurrComboUI();
        if (purrComboValue >= 100) startUltraBake();
      }

      /* Подпись и класс: пишем в DOM только при реальном изменении текста */
      function updatePurrComboUI() {
        if (purrComboLabelEl) {
          const text = ultraBakeActive
            /* Патч 3.2.13: пробел перед единицей времени («Ультра-Выпечка 3 сек»). */
            ? TT('purr.ultraLabel', 'Ultra Bake') + ' ' + Math.ceil(ultraBakeRemaining) + ' ' + TT('common.sec', 's')
            : (purrComboValue > 0 ? (TT('purr.label', 'Purr Combo') + ' ' + Math.round(purrComboValue) + '%') : TT('purr.label', 'Purr Combo'));
          if (text !== purrComboLastLabelText) {
            purrComboLastLabelText = text;
            purrComboLabelEl.textContent = text;
          }
        }
        if (purrComboWrapEl) purrComboWrapEl.classList.toggle('ultra', ultraBakeActive);
        if (purrComboFillEl) purrComboFillEl.style.transform = 'scaleX(' + (purrComboVisual / 100).toFixed(4) + ')';
      }

      /* Покадровое обновление: grace → спад → плавный визуал (нулевое дёрганье) */
      function updatePurrCombo(dt) {
        if (ultraBakeActive) {
          ultraBakeRemaining -= dt;
          if (ultraBakeRemaining <= 0) endUltraBake();
        } else {
          if (purrComboGraceLeft > 0) {
            purrComboGraceLeft = Math.max(0, purrComboGraceLeft - dt);
          } else if (purrComboValue > 0) {
            purrComboValue = Math.max(0, purrComboValue - PURR_DECAY_PER_SEC * dt);
          }
          if (purrSpeedMult > 1) {
            const targetMult = getPurrSpeedTarget(performance.now());
            purrSpeedMult += (targetMult - purrSpeedMult) * Math.min(1, dt * 4);
            if (purrSpeedMult < 1.001) purrSpeedMult = 1;
          }
        }

        const target = ultraBakeActive
          ? Math.max(0, Math.min(1, ultraBakeRemaining / PURR_ULTRA_DURATION)) * 100
          : purrComboValue;
        purrComboVisual += (target - purrComboVisual) * Math.min(1, dt * 14);
        if (Math.abs(target - purrComboVisual) < 0.05) purrComboVisual = target;
        if (purrComboFillEl) purrComboFillEl.style.transform = 'scaleX(' + (purrComboVisual / 100).toFixed(4) + ')';
        updatePurrComboUI();
      }

      function startUltraBake() {
        ultraBakeActive = true;
        ultraBakeRemaining = PURR_ULTRA_DURATION;
        window.__kotoUltraMult = 2;
        purrComboValue = 100;
        purrComboGraceLeft = 0;
        purrComboTapTimes = [];
        purrSpeedMult = 1;
        document.body.classList.add('ultra-bake');
        if (SoundFX && SoundFX.setTempo) SoundFX.setTempo(85);
        if (SoundFX && SoundFX.playClick) SoundFX.playClick(state.settings?.soundMuted);
        updatePurrComboUI();
        showGenericToast(getSvgIcon('fire', 22), TT('purr.ultraToastBadge', 'Ultra Bake!'), TT('purr.ultraToastTitle', 'Click x2 for 10 seconds!'), TT('purr.ultraToastReward', 'Purr Combo filled'));
      }

      function endUltraBake() {
        ultraBakeActive = false;
        ultraBakeRemaining = 0;
        window.__kotoUltraMult = 1;
        purrComboValue = 0;
        purrComboTapTimes = [];
        purrSpeedMult = 1;
        purrComboGraceLeft = 0;
        document.body.classList.remove('ultra-bake');
        if (SoundFX && SoundFX.resetTempo) SoundFX.resetTempo();
        updatePurrComboUI();
      }

      // Compare the original markup, not serialized innerHTML (browser normalizes attributes).
      const labels = new WeakMap();
      function setLabel(node, html) {
        if (labels.get(node) === html) return;
        const previous = labels.get(node);
        labels.set(node, html);
        // Keep the trailing currency image when only the price changes.
        const icon = html.indexOf('<img');
        if (icon > 0 && node.lastElementChild?.tagName === 'IMG' &&
            node.firstChild.nodeType === Node.TEXT_NODE && previous?.endsWith(html.slice(icon))) {
          node.firstChild.data = html.slice(0, icon);
        } else {
          node.innerHTML = html;
        }
      }

      /* Патч 3.2.13: единый расчёт плана покупки для карточки пекаря.
         Используется в полном рендере, в пофреймовом tick() и в обработчике
         клика. Раньше ветка «до вехи» жила только в renderGeneratorsList(),
         а tick() каждые 16 мс перезатирал кнопку на «+1» с одиночной ценой —
         поэтому режим выглядел нерабочим. */
      function getBuyPlan(id) {
        const data = getGeneratorDisplayData(id, state);
        if (!data) return { countToBuy: 0, cost: Infinity, canBuy: false, fallback: false };

        if (currentBatchMode === '10') {
          const batchCost = getBatchCost(id, 10, state);
          return { countToBuy: 10, cost: batchCost, canBuy: state.run.cookies >= batchCost && batchCost > 0, fallback: false };
        }
        if (currentBatchMode === 'milestone') {
          const mInfo = getBatchToMilestone(id, state);
          /* Патч 3.2.13: страховка от 0/NaN/Infinity в подписи кнопки.
             getBatchToMilestone уже отдаёт фолбэк после 200-го уровня, но если
             конфиг пекаря или цена всё же нечисловые — показываем одиночную
             покупку и блокируем её, а не рисуем «+1 / 0». */
          const safeCost = Number.isFinite(mInfo.cost) && mInfo.cost > 0
            ? mInfo.cost
            : data.nextCost;
          const safeCount = Number.isFinite(mInfo.count) && mInfo.count > 0
            ? Math.floor(mInfo.count)
            : 1;
          return {
            countToBuy: safeCount,
            cost: safeCost,
            canBuy: !!mInfo.canAfford && Number.isFinite(mInfo.cost) && mInfo.cost > 0,
            fallback: !!mInfo.fallback
          };
        }
        if (currentBatchMode === 'max') {
          const maxInfo = getMaxAffordable(id, state);
          if (maxInfo.count > 0) {
            return { countToBuy: maxInfo.count, cost: maxInfo.cost, canBuy: state.run.cookies >= maxInfo.cost, fallback: false };
          }
          return { countToBuy: 1, cost: maxInfo.cost, canBuy: false, fallback: false };
        }
        return { countToBuy: 1, cost: data.nextCost, canBuy: state.run.cookies >= data.nextCost && data.nextCost > 0, fallback: false };
      }

      function renderGeneratorsList() {
        const targetContainer = tabPanes.generators;

        GENERATOR_IDS.forEach((id) => {
          const data = getGeneratorDisplayData(id, state);
          if (!data) return;

          const plan = getBuyPlan(id);
          const countToBuy = plan.countToBuy;
          const cost = plan.cost;
          const canBuy = plan.canBuy;

          const perSecUnit = TT('common.perSec', '/s');
          const previewQty = countToBuy > 0 ? countToBuy : 1;
          const previewDelta = getRatePreviewDelta(id, state, previewQty);
          const previewText = T('gen.ratePreview', { v: formatRateDelta(previewDelta), u: perSecUnit }, '0 → +{v}{u}');
          /* Патч 3.2.8: у КУПЛЕННОГО пекаря (ур. > 0) в строке дохода стоит его
             текущий постоянный доход — все уровни × веха × постоянные множители
             (филиал × звёзды × соус × мука × гардероб). Прирост от следующей
             покупки (previewDelta) рисуется ТОЛЬКО у некупленного (ур. 0),
             иначе в зелёной строке купленного пекаря оказывался предпросмотр
             следующей покупки вместо его собственного дохода. */
          const currentPermRate = calcBakerCps(id, data.currentLevel) * getPermanentRateParts(state);
          let card = targetContainer.querySelector(`[data-card-gen-id="${id}"]`);
          if (!card) {
            card = document.createElement('div');
            card.className = 'generator-card';
            card.dataset.cardGenId = id;
            card.innerHTML = `
              <div class="generator-left">
                <div class="generator-avatar">${artIcon('bakers', id, 48)}</div>
                <div class="generator-info">
                  <div class="gen-title-row">
                    <span class="gen-name"></span>
                    <span class="gen-level-badge"></span>
                  </div>
                  <div class="gen-rate"></div>
                  <div class="milestone-progress-wrap">
                    <div class="milestone-bar-bg"><div class="milestone-bar-fill"></div></div>
                    <span class="milestone-text"></span>
                  </div>
                </div>
              </div>
              <button class="gen-buy-btn" data-gen-id="${id}">
                <span class="btn-buy-count"></span>
                <span class="btn-buy-cost">${getSvgIcon('cookie', 14)} <span></span></span>
              </button>`;
            targetContainer.appendChild(card);
          }

          const spikeBadge = data.milestoneMult > 1
            ? `<span class="milestone-badge-spike">x${data.milestoneMult} ${TT('gen.spike', 'SPEED!')}</span>`
            : '';
          setLabel(card.querySelector('.gen-name'), `${T('gen.' + id, null, data.name)} ${spikeBadge}`);
          card.querySelector('.gen-level-badge').textContent = `${TT('common.lvl', 'Lv.')} ${data.currentLevel}`;
          const rate = card.querySelector('.gen-rate');
          rate.classList.toggle('gen-rate-preview', !data.currentLevel);
          rate.dataset.genRate = data.currentLevel ? 'current' : 'preview';
          rate.textContent = data.currentLevel ? `+${formatRateDelta(currentPermRate)}${perSecUnit}` : previewText;
          card.querySelector('.milestone-bar-fill').style.width = `${Math.round(data.milestoneProgress * 100)}%`;
          card.querySelector('.milestone-text').textContent = data.progressText;
          card.classList.toggle('can-afford', canBuy);
          const buyBtn = card.querySelector('.gen-buy-btn');
          buyBtn.disabled = !canBuy;
          buyBtn.querySelector('.btn-buy-count').textContent = `+${countToBuy}`;
          buyBtn.querySelector('.btn-buy-cost span').textContent = formatNumber(cost);
          buyBtn.onclick = () => {
            /* Патч 3.2.13: план пересчитывается прямо на клике — защита от
               рассинхрона с tick() и от молчаливой покупки «+1» в режиме
               «Бонус», когда печенек не хватает на все N уровней. */
            const livePlan = getBuyPlan(id);
            if (!livePlan.canBuy || !Number.isFinite(livePlan.cost)) return;
            const amount = currentBatchMode === 'max' ? 'max' : livePlan.countToBuy;
            const result = buyGenerator(id, state, amount);
            if (result.success) {
              SoundFX.playBuy(state.settings.soundMuted);

              if (result.milestoneSpiked) {
                SoundFX.playFever(state.settings.soundMuted);
                card.classList.add('milestone-flash');
                setTimeout(() => card.classList.remove('milestone-flash'), 1000);
              }

              checkAchievements(state, showAchievementToast);
              renderStaticUI();
            }
          };
        });
      }
      function performPrestige() {
        const rewardStars = calculatePrestigeReward(state);
        if (rewardStars <= 0) return;

        /* Interstitial на переезде — ТОЛЬКО ПОСЛЕ начисления звёзд, сброса забега
           и saveToLocal (см. ниже), иначе реклама перекроет сохранение.
           Кулдаун 180 сек, общий adBusy-lock. */
        const prevPrestige = state.meta.prestigeCount || 0;
        const maxTierIdx = LOCATIONS_CONFIG.length - 1;
        /* На последнем филиале престиж идёт «по кругу»: звёзды капают,
           локация и награды не сбрасываются. */
        const isEndgameLoop = prevPrestige >= maxTierIdx;

        state.meta.stars += rewardStars;
        state.meta.lifetimeStars += rewardStars;
        /* Патч 2.3: каждая петля на 5-м филиале экспоненциально поднимает
           порог следующего переезда (reqCookies * 5^loops) — станок звёзд закрыт. */
        if (isEndgameLoop) {
          state.meta.endgameLoopCount = (state.meta.endgameLoopCount || 0) + 1;
        }
        if (!isEndgameLoop) state.meta.prestigeCount += 1;

        if (state.meta.prestigeCount === 1) {
          state.meta.yarn += 5;
          if (!state.meta.wardrobe.unlocked.includes('chef_hat_2')) state.meta.wardrobe.unlocked.push('chef_hat_2');
          if (!state.meta.wardrobe.unlocked.includes('red_bowtie')) state.meta.wardrobe.unlocked.push('red_bowtie');
          state.meta.wardrobe.equippedHead = 'chef_hat_2';
          state.meta.wardrobe.equippedNeck = 'red_bowtie';
        } else if (state.meta.prestigeCount === 2) {
          state.meta.yarn += 10;
          if (!state.meta.wardrobe.unlocked.includes('beret_royal')) state.meta.wardrobe.unlocked.push('beret_royal');
          if (!state.meta.wardrobe.unlocked.includes('gold_medal')) state.meta.wardrobe.unlocked.push('gold_medal');
          state.meta.wardrobe.equippedHead = 'beret_royal';
          state.meta.wardrobe.equippedNeck = 'gold_medal';
        } else if (state.meta.prestigeCount >= 3) {
          state.meta.yarn += 15;
          const activeLocReward = LOCATIONS_CONFIG[Math.min(state.meta.prestigeCount, LOCATIONS_CONFIG.length - 1)]?.rewardItem;
          if (activeLocReward) {
            if (activeLocReward.head && !state.meta.wardrobe.unlocked.includes(activeLocReward.head)) {
              state.meta.wardrobe.unlocked.push(activeLocReward.head);
              state.meta.wardrobe.equippedHead = activeLocReward.head;
            }
            if (activeLocReward.neck && !state.meta.wardrobe.unlocked.includes(activeLocReward.neck)) {
              state.meta.wardrobe.unlocked.push(activeLocReward.neck);
              state.meta.wardrobe.equippedNeck = activeLocReward.neck;
            }
          }
        }

        const vanLevel = state.meta?.perks?.start_van || 0;

        state.run.cookies = 0;
        state.run.lifetimeCookiesRun = 0;
        state.run.clickLevel = 1;
        subCookieAccumulator = 0;

        for (const id of GENERATOR_IDS) {
          state.run.generators[id] = 0;
        }

        if (vanLevel > 0) {
          state.run.generators.lapkolap = vanLevel * 2;
        }

        /* Переезд сам показывает Interstitial ниже (после saveToLocal),
           поэтому точечную рекламу смены локации внутри updateCatVisuals глушим. */
        suppressLocationInterstitial = true;
        try { updateCatVisuals(state); } finally { suppressLocationInterstitial = false; }
        SoundFX.playFever(state.settings.soundMuted);
        saveToLocal(state);
        checkAchievements(state, showAchievementToast);
        renderStaticUI();

        /* Interstitial показываем ТОЛЬКО после того, как звёзды начислены,
           забег сброшен и сейв записан в localStorage.
           В этой игре переезд — единственный способ купить/сменить локацию
           (см. LOCATIONS_CONFIG и renderPrestigeView), поэтому здесь стоит
           гейт 120 c активной вкладки: свежий игрок на первой смене рекламу
           не получает. Внутри хелпера — 180 c кулдаун, 45 c пауза после
           Rewarded и общий adBusy-lock. */
        try {
          if (typeof maybeShowFullscreenAd === 'function') {
            maybeShowFullscreenAd({ minSessionMs: 120000 });
          } else if (typeof canShowFullscreenNow === 'function' && canShowFullscreenNow() && !window.isAdBusy?.()) {
            showFullscreenAdv();
          }
        } catch (e) {}

        if (prevPrestige === 0 && state.meta.prestigeCount === 1) {
          showTutorial(
            getSvgIcon('baker', 48),
            `${getSvgIcon('baker', 22)} ${TT('prestige.new1Title', 'New branch: City Cafe!')}`,
            TT('prestige.new1Text', 'Congratulations! Your bakery reached the city level! The cat unlocked a tall chef hat and a neck bow tie, plus you got +5 green yarn balls!'),
            TT('prestige.new1Btn', 'Awesome!')
          );
        } else if (prevPrestige === 1 && state.meta.prestigeCount >= 2) {
          showTutorial(
            getSvgIcon('crown', 48),
            `${getSvgIcon('crown', 22)} ${TT('prestige.new2Title', 'New branch: Royal Palace!')}`,
            TT('prestige.new2Text', 'Triumph of pastry art! A gold master medal with a paw gleams on the chest, a velvet beret with a feather is unlocked, and you got +10 green yarn balls!'),
            TT('prestige.new2Btn', 'On to new heights!')
          );
        }
      }

      function renderPrestigeView() {
        const targetContainer = tabPanes.prestige;
        if (!targetContainer) return;

        // Прогресс считается от напеченного в этом забеге
        const runBaked = Math.max(state.run?.cookies || 0, state.run?.lifetimeCookiesRun || 0);
        const currentPrestige = state.meta?.prestigeCount || 0;
        const maxTier = LOCATIONS_CONFIG.length - 1;
        const isMaxBranch = currentPrestige >= maxTier;

        const targetLocIdx = Math.min(currentPrestige + 1, maxTier);
        const targetLoc = LOCATIONS_CONFIG[targetLocIdx] || LOCATIONS_CONFIG[0];

        /* Патч 2.3: единый расчёт порога и награды (учитывает эндгейм-петли) */
        const inspectorLvl = state?.meta?.perks?.generous_inspector || 0;
        const discountMult = 1 - Math.min(0.40, inspectorLvl * 0.04);
        const targetReq = (typeof getPrestigeRequirement === 'function')
          ? getPrestigeRequirement(state)
          : Math.max(1, Math.floor(targetLoc.reqCookies * discountMult));

        const progressPct = Math.min(100, Math.max(0, Math.floor((runBaked / targetReq) * 100)));
        const neededToNext = Math.max(0, targetReq - runBaked);

        const rewardStars = (typeof getPrestigeStarReward === 'function')
          ? getPrestigeStarReward(state)
          : (STARS_BY_BRANCH[currentPrestige + 1] || 10);
        /* На максимальном филиале престиж доступен повторно: звёзды фармятся,
           локация не сбрасывается. */
        const canPrestige = runBaked >= targetReq;

        const locNameT = T('loc.' + targetLoc.id, null, targetLoc.name);
        const branchTitle = isMaxBranch ? `${locNameT} (${TT('prestige.tickMax', 'Max level branch')})` : `${TT('prestige.branchNew', 'New branch:')} ${locNameT}`;
        const currentStarsMult = Math.round((state.meta.stars || 0) * 10);

        const btnText = canPrestige 
          ? (isMaxBranch 
              ? `${getSvgIcon('star', 15)} ${T('prestige.btnRun', { n: rewardStars }, 'New run (+{n} Stars)')}` 
              : `${getSvgIcon('crown', 15)} ${T('prestige.btnOpen', { name: locNameT, n: rewardStars }, 'Open “{name}” (+{n} Stars)')}`) 
          : `${TT('prestige.needMore', 'To move:')} ${formatNumber(neededToNext)} ${getSvgIcon('cookie', 14)}`;

        let banner = targetContainer.querySelector('.prestige-banner');
        if (!banner) {
          banner = document.createElement('div');
          banner.className = 'prestige-banner';
          banner.innerHTML = `
            <div class="prestige-header-row">
              <div class="prestige-banner-title"><span>${getSvgIcon('star', 18)}</span><span></span></div>
              <div class="prestige-badge-mult"></div>
            </div>
            <div class="prestige-progress-box">
              <div class="prestige-progress-label">
                <span id="prestige-progress-text"></span><span id="prestige-progress-pct"></span>
              </div>
              <div class="milestone-bar-bg" style="height:5px">
                <div id="prestige-bar-fill" class="milestone-bar-fill"></div>
              </div>
            </div>
            <button id="btn-do-prestige" class="btn-prestige-reset"><span id="btn-do-prestige-text"></span></button>`;
          banner.querySelector('#btn-do-prestige').addEventListener('click', performPrestige);
          targetContainer.appendChild(banner);
        }
        banner.querySelector('.prestige-banner-title').lastElementChild.textContent = branchTitle;
        banner.querySelector('.prestige-badge-mult').textContent = T('prestige.badgeMult', { p: currentStarsMult, c: state.meta.stars || 0 }, '+{p}% baking / +{c} click');
        banner.querySelector('#prestige-progress-text').textContent = isMaxBranch ? TT('prestige.progressMax', 'Max level branch') : T('prestige.progressNext', { a: formatNumber(runBaked), b: formatNumber(targetReq), p: progressPct }, 'Next branch: {a} / {b} ({p}%)');
        banner.querySelector('#prestige-progress-pct').textContent = `${progressPct}%`;
        banner.querySelector('#prestige-bar-fill').style.width = `${progressPct}%`;
        banner.querySelector('#btn-do-prestige').disabled = !canPrestige;
        setLabel(banner.querySelector('#btn-do-prestige-text'), btnText);

        Object.values(PRESTIGE_PERKS_CONFIG).forEach((perk) => {
          const currentLevel = state.meta.perks[perk.id] || 0;
          const isMax = currentLevel >= perk.maxLevel;
          const cost = isMax ? 0 : perk.getCost(currentLevel);
          const canAfford = !isMax && state.meta.stars >= cost;

          let card = targetContainer.querySelector(`[data-perk="${perk.id}"]`);
          if (!card) {
            card = document.createElement('div');
            card.className = 'perk-card';
            card.dataset.perk = perk.id;
            card.innerHTML = `
              <div class="perk-left">
                <div class="perk-icon-wrap">${artIcon('perks', perk.id, 44)}</div>
                <div class="perk-info">
                  <div class="perk-title-row"><span class="perk-title"></span><span class="perk-level"></span></div>
                  <span class="perk-desc"></span>
                </div>
              </div>
              <button class="perk-buy-btn"></button>`;
            targetContainer.appendChild(card);
          }
          card.querySelector('.perk-title').textContent = T('perk.' + perk.id, null, perk.name);
          card.querySelector('.perk-level').textContent = `${currentLevel} / ${perk.maxLevel}`;
          card.querySelector('.perk-desc').textContent = T('perk.' + perk.id + '.desc', null, perk.desc);
          const btn = card.querySelector('.perk-buy-btn');
          btn.disabled = !canAfford || isMax;
          setLabel(btn, isMax ? TT('common.maxUpper', 'MAX') : `${getSvgIcon('star', 13)} ${cost}`);
          btn.onclick = isMax ? null : () => {
            if (state.meta.stars >= cost) {
              state.meta.stars -= cost;
              state.meta.perks[perk.id] = currentLevel + 1;
              SoundFX.playBuy(state.settings.soundMuted);
              saveToLocal(state);
              renderStaticUI();
            }
          };
        });
      }
      function renderShopView() {
        const targetContainer = tabPanes.shop;
        const catnipLvl = state.meta?.shop?.catnip || 0;
        const pinLvl = state.meta?.shop?.goldenRollingPin || 0;
        const sauceLvl = state.meta?.shop?.creamSauce || 0;
        const bellLvl = state.meta?.shop?.catBell || 0;
        const jarLvl = state.meta?.shop?.fishJar || 0;

        const meteorLvl = state.meta?.shop?.meteorFlour || 0;
        const catnipCost = (catnipLvl + 1) * 3;
        const pinCost = (pinLvl + 1) * 6;
        const sauceCost = (sauceLvl + 1) * 10;
        const bellCost = (bellLvl + 1) * 5;
        const jarCost = (jarLvl + 1) * 8;
        const meteorCost = (meteorLvl + 1) * 15;

        const isBellMax = bellLvl >= 8;

        // Save field, translation key, button suffix and the existing price calculation.
        const items = [
          ['catnip', 'catnip', 'catnip', catnipLvl, catnipCost],
          ['goldenRollingPin', 'pin', 'rolling-pin', pinLvl, pinCost],
          ['creamSauce', 'sauce', 'cream-sauce', sauceLvl, sauceCost],
          ['catBell', 'bell', 'bell', bellLvl, bellCost],
          ['fishJar', 'jar', 'jar', jarLvl, jarCost],
          ['meteorFlour', 'meteor', 'meteor', meteorLvl, meteorCost]
        ];
        items.forEach(([id, key, suffix, level, cost]) => {
          let card = targetContainer.querySelector(`[data-shop="${id}"]`);
          const bell = id === 'catBell';
          const max = bell && isBellMax;
          if (!card) {
            card = document.createElement('div');
            card.className = 'shop-card';
            card.dataset.shop = id;
            card.innerHTML = `
              <div class="shop-card-left">
                <div class="shop-card-avatar">${artIcon('shop', id, 46)}</div>
                <div class="shop-card-info">
                  <div class="gen-title-row"><span class="gen-name"></span><span class="gen-level-badge"></span></div>
                  <span class="shop-card-desc"></span>
                </div>
              </div>
              <button id="btn-shop-${suffix}" class="shop-buy-btn"></button>`;
            targetContainer.appendChild(card);
          }
          card.querySelector('.gen-name').textContent = TT(`shop.${key}.name`, id);
          card.querySelector('.gen-level-badge').textContent = bell ? `${level} / 8` : `${TT('common.lvl', 'Lv.')} ${level}`;
          card.querySelector('.shop-card-desc').textContent = key === 'jar'
            ? T('shop.jar.desc', { s: Math.round(getMaxFeverDuration(state)) }, '+2 sec Fever ({s}s)')
            : TT(`shop.${key}.desc`, '');
          const btn = card.querySelector('.shop-buy-btn');
          btn.disabled = max || state.meta.fish < cost;
          setLabel(btn, max ? TT('common.maxUpper', 'MAX') : `${cost} ${getFishIconSvg(16)}`);
          btn.onclick = max ? null : () => {
            if (state.meta.fish >= cost) {
              state.meta.fish -= cost;
              state.meta.shop[id] = (state.meta.shop[id] || 0) + 1;
              SoundFX.playBuy(state.settings.soundMuted);
              saveToLocal(state);
              renderStaticUI();
            }
          };
        });
      }
      function renderWardrobeView() {
        const targetContainer = tabPanes.wardrobe;
        const currentSkin = state.meta?.wardrobe?.selectedSkin || 'default';

        if (!targetContainer.firstElementChild) {
          let skinPillsHtml = `
            <div class="skin-palette-selector">
              <span data-i18n="wardrobe.skinLabel" style="font-size: 0.76rem; font-weight: 800; color: var(--color-text-main); margin-right: 4px;">${TT('wardrobe.skinLabel', 'Color:')}</span>
              <div style="display: flex; gap: 8px; align-items: center;">
          `;

          CAT_SKINS_CATALOG.forEach(skin => {
            /* Патч 5 (P2-8): доступное имя кружку окраса сразу в разметке. */
            const skinName = TT('skin.' + skin.id, skin.id);
            skinPillsHtml += `
              <button class="skin-circle-btn" data-skin-id="${skin.id}" type="button"
                      aria-label="${skinName}" title="${skinName}"
                      style="background: ${skin.color};"></button>
            `;
          });
          skinPillsHtml += `</div></div>`;

          targetContainer.innerHTML = `
            <div class="wardrobe-slots-nav">
              <button id="slot-tab-head" data-i18n="wardrobe.tabHead" class="wardrobe-slot-tab ${activeWardrobeSlot === 'head' ? 'active' : ''}">${TT('wardrobe.tabHead', 'Headwear')}</button>
              <button id="slot-tab-neck" data-i18n="wardrobe.tabNeck" class="wardrobe-slot-tab ${activeWardrobeSlot === 'neck' ? 'active' : ''}">${TT('wardrobe.tabNeck', 'Neck & Accessories')}</button>
            </div>
            ${skinPillsHtml}
            <div class="wardrobe-grid" id="wardrobe-grid-content"></div>
          `;

          targetContainer.querySelectorAll('.skin-circle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
              const skinId = btn.dataset.skinId;
              if (!state.meta.wardrobe) state.meta.wardrobe = {};
              state.meta.wardrobe.selectedSkin = skinId;

              if (navigator.vibrate) {
                navigator.vibrate(15);
              }

              saveToLocal(state);
              updateCatVisuals(state);
              renderWardrobeView();
            });
          });

          targetContainer.querySelector('#slot-tab-head').addEventListener('click', () => {
            activeWardrobeSlot = 'head';
            renderWardrobeView();
          });

          targetContainer.querySelector('#slot-tab-neck').addEventListener('click', () => {
            activeWardrobeSlot = 'neck';
            renderWardrobeView();
          });

        }
        targetContainer.querySelector('#slot-tab-head').classList.toggle('active', activeWardrobeSlot === 'head');
        targetContainer.querySelector('#slot-tab-neck').classList.toggle('active', activeWardrobeSlot === 'neck');
        targetContainer.querySelectorAll('.skin-circle-btn').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.skinId === currentSkin);
          btn.title = TT('skin.' + btn.dataset.skinId, btn.dataset.skinId);
        });
        const grid = targetContainer.querySelector('#wardrobe-grid-content');
        if (grid.dataset.slot !== activeWardrobeSlot) {
          grid.replaceChildren();
          grid.dataset.slot = activeWardrobeSlot;
          targetContainer.parentElement.scrollTop = 0;
        }
        const items = WARDROBE_CATALOG[activeWardrobeSlot] || [];
        const unlocked = new Set(state.meta?.wardrobe?.unlocked || []);
        const currentStage = state.meta?.prestigeCount || 0;
        const equippedCurrent = activeWardrobeSlot === 'head' 
          ? state.meta?.wardrobe?.equippedHead 
          : state.meta?.wardrobe?.equippedNeck;

        items.forEach((item) => {
          const isUnlocked = unlocked.has(item.id);
          const isEquipped = equippedCurrent === item.id;
          const canAfford = state.meta.yarn >= item.cost;
          const isStageLocked = (item.unlockStage !== undefined && currentStage < item.unlockStage);

          let card = grid.querySelector(`[data-item="${item.id}"]`);
          if (!card) {
            card = document.createElement('div');
            card.className = 'wardrobe-card';
            card.dataset.item = item.id;
            const preview = item.id === 'neck_none' ? item.icon : artIcon('wardrobe', item.id, 48);
            card.innerHTML = `
              <div class="wardrobe-preview">${preview}</div>
              <div class="wardrobe-title"></div>
              <div class="wardrobe-bonus-badge"></div>
              <div class="wardrobe-desc"></div>
              <button class="wardrobe-btn"></button>`;
            grid.appendChild(card);
          }
          card.classList.toggle('equipped', isEquipped);
          card.querySelector('.wardrobe-title').textContent = T('item.' + item.id + '.name', null, item.name);
          card.querySelector('.wardrobe-bonus-badge').textContent = T('item.' + item.id + '.bonus', null, item.bonusDesc);
          card.querySelector('.wardrobe-desc').textContent = T('item.' + item.id + '.desc', null, item.desc);

          let btnClass = 'buy';
          let btnText = item.cost === 0 ? TT('common.get', 'Get') : `${TT('common.buy', 'Buy')} ${item.cost} ${getYarnIconSvg(14)}`;
          let btnDisabled = false;

          // Стало:
          /* ЖЁСТКАЯ БЛОКИРОВКА ПРЕСТИЖНЫХ ШАПОК И АКСЕССУАРОВ */
          if (isStageLocked) {
            btnClass = 'loc-locked';
            btnText = `${getSvgIcon('lock', 13)} ${T('wardrobe.btnStageLocked', { n: item.unlockStage + 1 }, 'Location {n}')}`;
            btnDisabled = true;
          } else if (item.isBase) {
            btnClass = 'base-locked';
            btnText = TT('wardrobe.btnDefault', 'Default ✓');
            btnDisabled = true;
          } else if (isEquipped) {
            /* Кнопка «Снять ✕» доступна ТОЛЬКО на надетых купленных/престижных вещах.
               Символ ✕ уже входит в строку i18n — второй раз не доклеиваем. */
            btnClass = 'unequip';
            btnText = TT('wardrobe.btnUnequip', 'Remove ✕');
          } else if (isUnlocked) {
            btnClass = 'equip';
            btnText = TT('wardrobe.btnEquip', 'Equip');
          } else {
            btnDisabled = !canAfford;
          }

          const btn = card.querySelector('.wardrobe-btn');
          btn.className = `wardrobe-btn ${btnClass}`;
          btn.disabled = btnDisabled;
          setLabel(btn, btnText);
          btn.onclick = () => {
            if (isStageLocked) return;
            if (item.isBase && isEquipped) return;

            if (isEquipped) {
              /* Снятие аксессуара мгновенно возвращает слот к базовому виду */
              if (activeWardrobeSlot === 'head') {
                state.meta.wardrobe.equippedHead = 'chef_hat_1';
              } else {
                state.meta.wardrobe.equippedNeck = 'neck_none';
              }
              SoundFX.playClick(state.settings.soundMuted);
              saveToLocal(state);
              updateCatVisuals(state);
              renderWardrobeView();
            } else if (isUnlocked) {
              if (activeWardrobeSlot === 'head') {
                state.meta.wardrobe.equippedHead = item.id;
              } else {
                state.meta.wardrobe.equippedNeck = item.id;
              }
              SoundFX.playBuy(state.settings.soundMuted);
              saveToLocal(state);
              updateCatVisuals(state);
              renderWardrobeView();
            } else {
              if (state.meta.yarn >= item.cost) {
                state.meta.yarn -= item.cost;
                if (!state.meta.wardrobe.unlocked.includes(item.id)) {
                  state.meta.wardrobe.unlocked.push(item.id);
                }
                if (activeWardrobeSlot === 'head') {
                  state.meta.wardrobe.equippedHead = item.id;
                } else {
                  state.meta.wardrobe.equippedNeck = item.id;
                }
                SoundFX.playFever(state.settings.soundMuted);
                saveToLocal(state);
                updateCatVisuals(state);
                renderStaticUI();
                showGenericToast(getSvgIcon('bow', 20), TT('wardrobe.toastBadge', 'Chef Wardrobe!'), T('wardrobe.toastTitle', { name: T('item.' + item.id + '.name', null, item.name) }, 'Unlocked: {name}!'), T('wardrobe.toastReward', { bonus: T('item.' + item.id + '.bonus', null, item.bonusDesc) }, '{bonus} active!'));
              }
            }
          };
        });
      }
      function renderAchievementsModal() {
        achievementsModalList.innerHTML = '';
        const unlockedSet = new Set(Array.isArray(state.meta?.achievements) ? state.meta.achievements : []);

        const total = ACHIEVEMENTS_CONFIG.length;
        const done = unlockedSet.size;
        const header = document.createElement('div');
        header.className = 'ach-progress-header';
        header.innerHTML = '<div class="ach-progress-title">' + T('ach.progress', { done: done, total: total }, 'Unlocked {done} of {total} achievements') + '</div>' +
          '<div class="ach-progress-bar-bg"><div class="ach-progress-bar-fill" style="width:' + Math.round((done/total)*100) + '%"></div></div>';
        achievementsModalList.appendChild(header);

        ACHIEVEMENTS_CONFIG.forEach((ach) => {
          const isDone = unlockedSet.has(ach.id);
          const goal = ach.goal || 1;
          let cur = 0;
          try { cur = ach.getProgress ? ach.getProgress(state) : (isDone ? goal : 0); } catch (e) { cur = 0; }
          cur = Math.max(0, Math.min(cur, goal));
          const pct = Math.round((cur / goal) * 100);
          const fmt = (v) => {
            if (v >= 1e9) return (v/1e9).toFixed(v % 1e9 === 0 ? 0 : 1) + TT('unit.billions', ' B');
            if (v >= 1e6) return (v/1e6).toFixed(v % 1e6 === 0 ? 0 : 1) + TT('unit.millions', ' M');
            if (v >= 1e3) return (v/1e3).toFixed(v % 1e3 === 0 ? 0 : 1) + TT('unit.thousands', ' K');
            return String(Math.floor(v));
          };
          const item = document.createElement('div');
          item.className = 'achievement-item' + (isDone ? ' unlocked' : '');
          item.innerHTML = `
            <div class="ach-left">
              <div class="ach-icon">${ach.icon}</div>
              <div class="ach-texts">
                <span class="ach-title">${T('ach.' + ach.id + '.title', null, ach.title)}</span>
                <span class="ach-desc">${T('ach.' + ach.id + '.desc', null, ach.desc)}</span>
                ${isDone ? '' : `<div class="ach-progress-wrap"><div class="ach-mini-bar-bg"><div class="ach-mini-bar-fill" style="width:${pct}%"></div></div><span class="ach-progress-text">${fmt(cur)} / ${fmt(goal)}</span></div>`}
              </div>
            </div>
            <div class="ach-status-badge ${isDone ? 'done' : 'locked'}">
              ${isDone ? TT('ach.done', '✓ Completed') : `+${ach.rewardFish} ${getFishIconSvg(15)}`}
            </div>
          `;
          achievementsModalList.appendChild(item);
        });
      }

      function renderBakerPassport() {
        if (!passportModalList) return;
        passportModalList.innerHTML = '';
        const totalTime = Math.floor(state.stats?.playTimeSeconds || 0);
        const hrs = Math.floor(totalTime / 3600);
        const mins = Math.floor((totalTime % 3600) / 60);
        const secs = totalTime % 60;
        const timeStr = hrs > 0 ? T('pass.timeHours', { h: hrs, m: mins }, hrs + 'h ' + mins + 'm') : (mins > 0 ? T('pass.timeMinutes', { m: mins, s: secs }, mins + 'm ' + secs + 's') : T('pass.timeSeconds', { s: secs }, secs + 's'));
        const clickPower = getClickPower(state);
        const passiveRate = calculateTotalRate(state);
        const critLvl = state.meta?.perks?.crit_crust || 0;
        const stats = [
          { label: TT('pass.time', 'Time in game'), value: timeStr, icon: 'clock' },
          { label: TT('pass.totalBaked', 'Total baked'), value: formatNumber(state.stats?.totalCookiesAllTime || 0), icon: 'cookie' },
          { label: TT('pass.totalClicks', 'Total clicks'), value: formatNumber(state.stats?.totalClicks || 0), icon: 'paw' },
          { label: TT('pass.fishCaught', 'Fish caught'), value: formatNumber(state.stats?.fishCaught || 0), icon: 'fish' },
          { label: TT('pass.boxesOpened', 'Parcels opened'), value: formatNumber(state.stats?.boxesCaught || 0), icon: 'box' },
          { label: TT('pass.relocations', 'Relocations (prestige)'), value: String(state.meta?.prestigeCount || 0), icon: 'star' },
          { label: TT('pass.clickPower', 'Click power'), value: T('pass.clickPowerValue', { n: formatNumber(clickPower) }, formatNumber(clickPower) + ' per click'), icon: 'lightning' },
          { label: TT('pass.passive', 'Passive income'), value: formatNumber(passiveRate) + TT('common.perSec', '/s'), icon: 'clock_dark' },
          { label: TT('pass.critChance', 'Crit chance'), value: Math.round(Math.min(0.3, critLvl * 0.03) * 100) + '% (x' + (typeof CRIT_MULTIPLIER === 'number' ? CRIT_MULTIPLIER : 5) + ')', icon: 'fire' }
        ];
        const wrap = document.createElement('div');
        wrap.className = 'passport-grid';
        stats.forEach((st) => {
          const card = document.createElement('div');
          card.className = 'passport-card';
          card.innerHTML = `
            <div class="passport-card-icon">${getSvgIcon(st.icon, 22)}</div>
            <div class="passport-card-text">
              <span class="passport-card-label">${st.label}</span>
              <span class="passport-card-value">${st.value}</span>
            </div>
          `;
          wrap.appendChild(card);
        });
        passportModalList.appendChild(wrap);
      }

      btnOpenAchievements.addEventListener('click', () => {
          achTabButtons.forEach((b) => b.classList.remove('active'));
          if (achTabButtons[0]) achTabButtons[0].classList.add('active');
          if (passportModalList) {
            passportModalList.classList.add('hidden');
            passportModalList.scrollTop = 0;
          }
          if (achievementsModalList) {
            achievementsModalList.classList.remove('hidden');
            achievementsModalList.scrollTop = 0;
          }
        renderAchievementsModal();
        achievementsModal.classList.remove('hidden');
      });


      achTabButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          achTabButtons.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const tab = btn.dataset.achTab;
          if (tab === 'passport') {
            renderBakerPassport();
            if (achievementsModalList) achievementsModalList.classList.add('hidden');
            if (passportModalList) {
              passportModalList.classList.remove('hidden');
              passportModalList.scrollTop = 0;
            }
          } else {
            renderAchievementsModal();
            if (passportModalList) passportModalList.classList.add('hidden');
            if (achievementsModalList) {
              achievementsModalList.classList.remove('hidden');
              achievementsModalList.scrollTop = 0;
            }
          }
        });
      });

      btnCloseAchievements.addEventListener('click', () => {
        achievementsModal.classList.add('hidden');
      });

      btnOpenSettings.addEventListener('click', () => {
        resetConfirmActions.style.display = 'none';
        btnPromptReset.style.display = 'block';
        settingsModal.classList.remove('hidden');
      });

      const btnToggleFullscreen = document.getElementById('btn-toggle-fullscreen');
      if (btnToggleFullscreen) {
        /* Кнопка живёт в окне настроек и работает как переключатель ВКЛ/ВЫКЛ */
        const syncFullscreenBtn = () => {
          const isFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
          btnToggleFullscreen.textContent = isFull ? TT('common.off', 'OFF') : TT('common.on', 'ON');
          btnToggleFullscreen.classList.toggle('off', isFull);
        };
        btnToggleFullscreen.addEventListener('click', () => {
          const docEl = document.documentElement;
          const isFull = document.fullscreenElement || document.webkitFullscreenElement;
          if (!isFull) {
            if (docEl.requestFullscreen) {
              try { docEl.requestFullscreen(); } catch (e1) {}
            } else if (docEl.webkitRequestFullscreen) {
              try { docEl.webkitRequestFullscreen(); } catch (e2) {}
            } else if (window.ysdk && window.ysdk.screen && window.ysdk.screen.fullscreen && window.ysdk.screen.fullscreen.request) {
              try { window.ysdk.screen.fullscreen.request(); } catch (e3) {}
            }
          } else {
            if (document.exitFullscreen) {
              try { document.exitFullscreen(); } catch (e4) {}
            } else if (document.webkitExitFullscreen) {
              try { document.webkitExitFullscreen(); } catch (e5) {}
            }
          }
          SoundFX.init();
          setTimeout(syncFullscreenBtn, 60);
        });
        document.addEventListener('fullscreenchange', syncFullscreenBtn);
        document.addEventListener('webkitfullscreenchange', syncFullscreenBtn);
        syncFullscreenBtn();
      }

      btnCloseSettings.addEventListener('click', () => {
        settingsModal.classList.add('hidden');
      });

      function updateSoundUI() {
        const isSoundMuted = !!state.settings.soundMuted;
        btnToggleSound.textContent = isSoundMuted ? TT('common.off', 'OFF') : TT('common.on', 'ON');
        btnToggleSound.classList.toggle('off', isSoundMuted);
        setLabel(soundIconIndicator, getSvgIcon(isSoundMuted ? 'sound_off' : 'sound_on', 18));

        const isMusicMuted = !!state.settings.musicMuted;
        if (btnToggleMusic) {
          btnToggleMusic.textContent = isMusicMuted ? TT('common.off', 'OFF') : TT('common.on', 'ON');
          btnToggleMusic.classList.toggle('off', isMusicMuted);
        }
        if (musicIconIndicator) {
          setLabel(musicIconIndicator, getSvgIcon(isMusicMuted ? 'music_off' : 'music_on', 18));
        }
      }

      btnToggleSound.addEventListener('click', () => {
        state.settings.soundMuted = !state.settings.soundMuted;
        updateSoundUI();
        SoundFX.playClick(state.settings.soundMuted);
        saveToLocal(state);
      });

      if (btnToggleMusic) {
        btnToggleMusic.addEventListener('click', () => {
          state.settings.musicMuted = !state.settings.musicMuted;
          updateSoundUI();
          if (state.settings.musicMuted) {
            SoundFX.stopMusic();
          } else {
            SoundFX.startMusic(false);
          }
          SoundFX.playClick(state.settings.soundMuted);
          saveToLocal(state);
        });
      }

      /* Подтверждение сброса: явный текст, авто-отмена через 4 с и от клика вне блока */
      let resetConfirmTimer = null;
      function closeResetConfirm() {
        if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
        resetConfirmTimer = null;
        resetConfirmActions.style.display = 'none';
        btnPromptReset.style.display = 'block';
      }

      btnPromptReset.addEventListener('click', () => {
        btnPromptReset.style.display = 'none';
        resetConfirmActions.style.display = 'flex';
        const confirmTitle = resetConfirmActions.querySelector('.reset-confirm-title');
        if (confirmTitle) confirmTitle.textContent = TT('settings.resetConfirmTitle', 'Really reset?');
        if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(closeResetConfirm, 4000);
      });

      btnCancelReset.addEventListener('click', () => {
        closeResetConfirm();
      });

      /* Клик мимо блока сброса снимает подтверждение */
      document.addEventListener('pointerdown', (e) => {
        if (resetConfirmActions.style.display === 'flex') {
          if (!resetConfirmActions.contains(e.target) && e.target !== btnPromptReset) {
            closeResetConfirm();
          }
        }
      }, true);

      btnExecuteReset.addEventListener('click', () => {
        closeResetConfirm();
        /* Патч 5 (P2-2): сброс во время Ультра-Выпечки не должен оставлять
           x2 к клику, класс ultra-bake на body и ускоренный темп музыки. */
        endUltraBake();
        purrComboValue = 0;
        purrComboVisual = 0;
        purrSpeedMult = 1;
        purrComboGraceLeft = 0;
        purrComboTapTimes = [];
        purrComboLastLabelText = '';
        if (SoundFX && SoundFX.resetTempo) SoundFX.resetTempo();
        state = createInitialState();
        /* КРИТИЧНО: внешние ссылки (консоль, E2E) держат window.state → перепривязываем */
        window.state = state;
        subCookieAccumulator = 0;
        saveToLocal(state);
        settingsModal.classList.add('hidden');
        updateCatVisuals(state);

        const curHand = document.getElementById('currency-tutorial-hand');
        if (curHand) {
          curHand.classList.remove('hidden');
          curHand.style.display = 'block';
        }

        renderStaticUI();
      });

      const currenciesGuideModal = document.getElementById('currencies-guide-modal');
      const btnCloseCurrenciesGuide = document.getElementById('btn-close-currencies-guide');
      const topBarCurrencies = document.querySelector('.top-bar-currencies');
      const currencyTutorialHand = document.getElementById('currency-tutorial-hand');

      if (!state.tutorials?.currenciesSeen && currencyTutorialHand) {
        currencyTutorialHand.classList.remove('hidden');
      }

      if (topBarCurrencies && currenciesGuideModal) {
        topBarCurrencies.addEventListener('click', () => {
          if (!state.tutorials?.currenciesSeen) {
            state.tutorials.currenciesSeen = true;
            if (currencyTutorialHand) currencyTutorialHand.classList.add('hidden');
            saveToLocal(state);
          }
          currenciesGuideModal.classList.remove('hidden');
          SoundFX.playClick(state.settings?.soundMuted);
        });
      }

      if (btnCloseCurrenciesGuide && currenciesGuideModal) {
        btnCloseCurrenciesGuide.addEventListener('click', () => {
          currenciesGuideModal.classList.add('hidden');
        });
      }

      function updateHudNumber(el, value) {
        const text = formatNumber(value);
        if (el.textContent === text) return;
        el.textContent = text;
        el.classList.toggle('compact', text.length > 3);
      }

      function renderStaticUI() {
        updateHudNumber(starsDisplay, state.meta?.stars || 0);
        updateHudNumber(fishDisplay, state.meta?.fish || 0);
        updateHudNumber(yarnDisplay, state.meta?.yarn || 0);

        const clickCost = getClickUpgradeCost(state.run.clickLevel);
        const clickPower = getClickPower(state);
        
        clickLevelVal.textContent = state.run.clickLevel;
        clickPowerDisplay.textContent = `(+${formatNumber(clickPower)})`;
        clickCostDisplay.textContent = formatNumber(clickCost);
        btnUpgradeClick.classList.toggle('compact', clickCostDisplay.textContent.length > 4);

        if (state.run.cookies >= clickCost) {
          btnUpgradeClick.classList.add('can-afford');
        } else {
          btnUpgradeClick.classList.remove('can-afford');
        }

        updateSoundUI();
        updateWheelBtnState();

        if (activeTabId === 'generators') {
          renderGeneratorsList();
        } else if (activeTabId === 'prestige') {
          renderPrestigeView();
        } else if (activeTabId === 'shop') {
          renderShopView();
        } else if (activeTabId === 'wardrobe') {
          renderWardrobeView();
        }
      }

      // Запуск фоновой музыки по первому клику/касанию (требование автоплея в браузерах)
      const tryStartMusicOnInteraction = () => {
        if (!state.settings.musicMuted) {
          SoundFX.startMusic(false);
        }
        window.removeEventListener('pointerdown', tryStartMusicOnInteraction);
        window.removeEventListener('keydown', tryStartMusicOnInteraction);
      };
      window.addEventListener('pointerdown', tryStartMusicOnInteraction, { once: true });
      window.addEventListener('keydown', tryStartMusicOnInteraction, { once: true });

      window.addEventListener('beforeunload', () => saveToLocal(state));

      /* Патч 3: полный перерендер интерфейса после смены языка (SDK или вручную) */
      window.refreshUIAfterLangChange = function refreshUIAfterLangChange() {
        try { if (window.I18N && I18N.applyDOM) I18N.applyDOM(); } catch (e) {}
        try {
          updateCatVisuals(state);
          renderStaticUI();
          renderAchievementsModal();
          renderBakerPassport();
          updateWheelBtnState();
          drawFortuneWheel();
          updateSoundUI();
          purrComboLastLabelText = '';
          updatePurrComboUI();
        } catch (e) {}
      };
      window.setUiLanguage = function setUiLanguage(lang) {
        if (!window.I18N) return;
        I18N.setLang(lang);
        window.refreshUIAfterLangChange();
      };
      /* Патч 3.2.1: отладочные хуки для E2E-проверок из продакового кода убраны. */
      try { if (window.I18N && I18N.applyDOM) I18N.applyDOM(); } catch (e) {}

      /* === Пауза: тик, звук и GameplayAPI идут через единый window.PauseManager === */
      function isAnyPauseReason() {
        return !!(window.PauseManager && window.PauseManager.isPaused());
      }

       /* === Сдвиг абсолютных таймеров баффов на длительность паузы ===
          Баффы хранят момент окончания как Date.now()-timestamp
          (adMultiplierExpiresAt, sugarRushExpiresAt).
          Пока идёт 30-секундная реклама или пауза платформы, реальное время
          продолжает идти, поэтому при выходе из паузы сдвигаем активные
          timestamp-баффы вперёд на длительность паузы — иначе оплаченный
          рекламой x2 сгорает прямо во время просмотра.
          Патч 2.1: timelapseCooldownUntil сюда НЕ входит — 20-минутный откат
          «+2ч» обязан тикать в реальном времени, даже если вкладка свёрнута. */
       let pauseAccountingActive = false;
       let pauseStartedAt = 0;

       function shiftTimestampBoosts(pausedMs) {
         if (!(pausedMs > 0)) return pausedMs;
         const boosts = state && state.boosts ? state.boosts : null;
         if (!boosts) return pausedMs;
         const pauseEndedAt = pauseStartedAt + pausedMs;

         let shifted = false;
         ['adMultiplierExpiresAt', 'sugarRushExpiresAt'].forEach((key) => {
           const endAt = Number(boosts[key]) || 0;
           if (endAt > pauseStartedAt) {
             boosts[key] = endAt + pausedMs;
             shifted = true;
           }
         });

         /* Настроение кота и прочие Date.now()-ориентиры из game.js */
         try {
           if (typeof window.shiftPauseTimestamps === 'function') {
             window.shiftPauseTimestamps(pausedMs, pauseStartedAt);
           }
         } catch (e) {}

         if (shifted) {
           try { if (typeof saveToLocal === 'function') saveToLocal(state); } catch (e) {}
         }
         return pauseEndedAt;
       }

      /* Наблюдаем за class-атрибутом модалок, чтобы не править каждый обработчик открытия. */
      if (typeof MutationObserver !== 'undefined') {
        const modalObserver = new MutationObserver(() => {
          if (window.PauseManager) window.PauseManager.syncModalState();
        });
        ['settings-modal', 'achievements-modal', 'modal-fortune-wheel',
          'offline-modal', 'tutorial-modal', 'modal-box-reward', 'currencies-guide-modal'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) modalObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
          });
      }
      /* Патч 5 (P1-3): стартовая синхронизация — 7 шторок в разметке уже имеют
         .hidden, поэтому сразу получаем aria-hidden + inert и 0 фокусируемых
         элементов внутри скрытых модалок (наблюдатель срабатывает только на изменения). */
      if (window.PauseManager) window.PauseManager.syncModalState();

      window.addEventListener('blur', () => {        saveToLocal(state);
        if (window.PauseManager) window.PauseManager.setWindowBlurred(true);
      });

      window.addEventListener('focus', () => {
        if (window.PauseManager) window.PauseManager.setWindowBlurred(false);
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) saveToLocal(state);
        if (window.PauseManager) window.PauseManager.setTabHidden(document.hidden === true);
      });

      /* Страховка от залипания на паузе в iframe: браузер может не прислать focus обратно.
         Живой документ + живой фокус + пользователь реально нажал → снимаем «window blurred». */
      document.addEventListener('pointerdown', () => {
        if (!document.hidden && document.hasFocus()) {
          if (window.PauseManager && window.PauseManager.isWindowBlurred) {
            window.PauseManager.setWindowBlurred(false);
          }
        }
      }, true);

      /* Патч 5 (P1-2): Escape и клик по подложке закрывают верхнюю открытую шторку.
         Офлайн-доход закрываем ТОЛЬКО через штатную кнопку «Забрать как есть»:
         начисление выручки привязано к ней (btnClaimOfflineBase.onclick), и простое
         снятие класса .hidden молча потеряло бы офлайн-выпечку. */
      const MODAL_CLOSE_BY_BACKDROP = {
        'settings-modal': () => document.getElementById('settings-modal')?.classList.add('hidden'),
        'achievements-modal': () => document.getElementById('achievements-modal')?.classList.add('hidden'),
        'modal-fortune-wheel': () => {
          if (!isWheelSpinning) document.getElementById('modal-fortune-wheel')?.classList.add('hidden');
        },
        'currencies-guide-modal': () => document.getElementById('currencies-guide-modal')?.classList.add('hidden'),
        'tutorial-modal': () => closeTutorialFromOutside(),
        'offline-modal': () => {
          if (window.isAdBusy && window.isAdBusy()) return;
          if (typeof btnClaimOfflineBase.onclick === 'function') btnClaimOfflineBase.onclick();
          else document.getElementById('offline-modal')?.classList.add('hidden');
        },
        /* Награда за посылку необратима — закрываем только по явной кнопке. */
        'modal-box-reward': null
      };

      function closeTopModal() {
        const ids = ['settings-modal', 'achievements-modal', 'modal-fortune-wheel',
          'offline-modal', 'modal-box-reward', 'tutorial-modal', 'currencies-guide-modal'];
        let top = null;
        let topZ = -1;
        for (const id of ids) {
          const el = document.getElementById(id);
          if (!el || el.classList.contains('hidden')) continue;
          const z = parseInt(window.getComputedStyle(el).zIndex, 10) || 0;
          if (z >= topZ) { topZ = z; top = el; }
        }
        if (!top) return false;
        const closer = MODAL_CLOSE_BY_BACKDROP[top.id];
        if (!closer) return false;
        closer();
        return true;
      }

      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' && e.key !== 'Esc') return;
        if (closeTopModal()) {
          e.preventDefault();
          try { if (window.PauseManager) window.PauseManager.syncModalState(); } catch (err) {}
        }
      });

      document.addEventListener('click', (e) => {
        const backdrop = e.target && e.target.closest ? e.target.closest('.modal-backdrop') : null;
        if (!backdrop || e.target !== backdrop) return;
        if (backdrop.id === 'order-modal-overlay') return; /* у контракта свой обработчик */
        const closer = MODAL_CLOSE_BY_BACKDROP[backdrop.id];
        if (!closer) return;
        closer();
        try { if (window.PauseManager) window.PauseManager.syncModalState(); } catch (err) {}
      });

      /* Патч 5 (P2-5): страховка от перетаскивания картинок (остались 2 IMG вне
         .art-icon). CSS user-drag поддерживается не везде — гасим dragstart. */
      document.addEventListener('dragstart', (e) => {
        const t = e.target;
        if (t && t.tagName === 'IMG') e.preventDefault();
      });

      /* Запрет контекстного меню (требование Яндекс Игр: ПКМ не должен ломать игру) */
      document.addEventListener('contextmenu', (e) => e.preventDefault());

      updateCatVisuals(state);
      renderStaticUI();
      if (state.boosts.activeOrder) renderOrderBadge();
      let lastTimestamp = performance.now();
      let saveAccumulator = 0;

      function tick(currentTimestamp) {
        let dt = (currentTimestamp - lastTimestamp) / 1000;
        lastTimestamp = currentTimestamp;

        if (dt > 1.0) dt = 1.0;
        if (dt < 0 || Number.isNaN(dt)) dt = 0;

        /* Пока игра на паузе (реклама, пауза платформы, свёрнутая вкладка,
           открытая модалка) — не крутим таймеры баффов и не копим доход. */
        if (isAnyPauseReason()) {
          /* Цикл обязан жить: rAF планируем всегда, иначе после первой паузы игра умрёт навсегда.
             lastTimestamp сдвигаем ещё раз перед ранним выходом, чтобы после рекламы/паузы
             не прилетел скачок dt и не сожглись таймеры баффов. */
         lastTimestamp = currentTimestamp;
         if (!pauseAccountingActive) pauseStartedAt = Date.now();
         pauseAccountingActive = true;
         requestAnimationFrame(tick);
         return;
       }
       /* Вышли из паузы: возвращаем баффам время, которое они провели на паузе,
          чтобы 30-секундная реклама не сжигала x2 и Сахарный раж. */
       if (pauseAccountingActive) {
         pauseAccountingActive = false;
         const pausedMs = pauseStartedAt ? Math.max(0, Date.now() - pauseStartedAt) : 0;
         shiftTimestampBoosts(pausedMs);
         pauseStartedAt = 0;
       }
       const maxFeverDur = getMaxFeverDuration(state);

        if (state.boosts.feverActive) {
          feverRemainingTimer -= dt;
          if (feverRemainingTimer <= 0) {
            state.boosts.feverActive = false;
            state.boosts.feverProgress = 0;
            state.boosts.feverBonusMultiplier = 0;
            feverRemainingTimer = 0;
            /* Патч 2.3: кулдаун шкалы после окончания Лихорадки */
            state.boosts.feverCooldownUntil = Date.now() + FEVER_CONFIG.cooldownSeconds * 1000;
            state.boosts.feverCroissantsUsed = 0;
            clearAllCroissants();
            const wrapper = document.getElementById('fever-wrapper');
            if (wrapper) wrapper.classList.remove('fever-active');
          } else {
            state.boosts.feverProgress = Math.max(0, (feverRemainingTimer / maxFeverDur) * 100);
            
            if (Math.random() < 0.35) {
              spawnFeverSpark();
            }

            // Спавн 1-2 круассанов каждые 2.5 - 3.5 секунды
            nextCroissantSpawnTimer -= dt;
            if (nextCroissantSpawnTimer <= 0) {
              nextCroissantSpawnTimer = 2.5 + Math.random() * 1.0;
              const spawnCount = Math.random() < 0.4 ? 2 : 1;
              for (let c = 0; c < spawnCount; c++) {
                setTimeout(() => {
                  if (state.boosts.feverActive) spawnFeverCroissant(state);
                }, c * 260);
              }
            }
          }
        } else if (state.boosts.feverProgress > 0 && !isFeverOnCooldown(state)) {
          state.boosts.feverProgress = Math.max(0, state.boosts.feverProgress - 2.5 * dt);
        } else if (state.boosts.feverProgress > 0) {
          /* На кулдауне шкала не копится и не держит остаток */
          state.boosts.feverProgress = 0;
        }

        // Мур-комбо: набор, grace-период, плавное затухание, таймер Ультра-Выпечки
        updatePurrCombo(dt);

        // Перк «Авто-булочник»: автоматический клик по коту
        const autoClickRate = (typeof getAutoClickRate === 'function') ? getAutoClickRate(state) : 0;
        if (autoClickRate > 0) {
          autoClickAccumulator = (autoClickAccumulator || 0) + autoClickRate * dt;
          const autoClicks = Math.floor(autoClickAccumulator);
          if (autoClicks > 0) {
            autoClickAccumulator -= autoClicks;
            const power = getClickPower(state);
            const gain = power * autoClicks;
            state.run.cookies += gain;
            state.run.lifetimeCookiesRun += gain;
            state.stats.totalCookiesAllTime += gain;
            state.stats.totalClicks += autoClicks;
            /* Патч 2.3: автоклики НЕ наполняют шкалу Лихорадки и не запускают её (AFK-защита) */
          }
        }

        const orderRushPill = document.getElementById('order-rush-pill');
        const orderRushTimerLabel = document.getElementById('order-rush-timer-label');
        const orderRushMultLabel = document.getElementById('order-rush-mult-label');

        if (state.boosts.orderRushTimer > 0) {
          state.boosts.orderRushTimer = Math.max(0, state.boosts.orderRushTimer - dt);
          if (orderRushPill) {
            orderRushPill.style.display = 'inline-flex';
            if (orderRushTimerLabel) orderRushTimerLabel.textContent = `${Math.ceil(state.boosts.orderRushTimer)} ${TT('common.secShort', 's')}`;
            if (orderRushMultLabel) orderRushMultLabel.textContent = `x${state.boosts.orderRushMultiplier || 2}`;
          }
        } else {
          if (orderRushPill) orderRushPill.style.display = 'none';
        }

        const sugarRushPill = document.getElementById('sugar-rush-pill');
        const sugarRushTimerLabel = document.getElementById('sugar-rush-timer-label');
        const sugarRushExpiry = state.boosts?.sugarRushExpiresAt || 0;
        const nowCurrentMs = Date.now();

        if (sugarRushExpiry > nowCurrentMs) {
          if (sugarRushPill) {
            sugarRushPill.style.display = 'inline-flex';
            if (sugarRushTimerLabel) {
              sugarRushTimerLabel.textContent = `${Math.ceil((sugarRushExpiry - nowCurrentMs) / 1000)} ${TT('common.secShort', 's')}`;
            }
          }
        } else {
          if (sugarRushPill) sugarRushPill.style.display = 'none';
        }

        const nowLoopMs = Date.now();
        const tlCooldown = state.boosts.timelapseCooldownUntil || 0;
        const btnTimelapseEl = document.getElementById('btn-timelapse-boost');
        const timelapseLabelEl = document.getElementById('timelapse-btn-label');

        if (btnTimelapseEl && timelapseLabelEl) {
          if (tlCooldown > nowLoopMs) {
            btnTimelapseEl.style.opacity = '0.6';
            btnTimelapseEl.style.pointerEvents = 'none';
            btnTimelapseEl.classList.add('is-on-cooldown');
            timelapseLabelEl.textContent = formatTime(Math.ceil((tlCooldown - nowLoopMs) / 1000), 'timer');
          } else {
            btnTimelapseEl.style.opacity = '1';
            btnTimelapseEl.style.pointerEvents = 'auto';
            btnTimelapseEl.classList.remove('is-on-cooldown');
            timelapseLabelEl.textContent = TT('boost.timelapseLabel', '+2h');
          }
        }

        if (state.boosts?.activeOrder) {
          state.boosts.activeOrder.timeLeft -= dt;
          if (state.boosts.activeOrder.timeLeft <= 0) {
            cancelActiveOrder();
          } else {
            updateOrderUI();
          }
        } else {
          if (state.boosts.nextOrderCooldown > 0) {
            state.boosts.nextOrderCooldown -= dt;
          } else if (!state.boosts.feverActive) {
            triggerRandomOrder();
          }
        }

        const currentRate = calculateTotalRate(state);
        if (currentRate > 0 && dt > 0) {
          subCookieAccumulator += currentRate * dt;
          const intEarned = Math.floor(subCookieAccumulator);
          if (intEarned > 0) {
            state.run.cookies += intEarned;
            state.run.lifetimeCookiesRun += intEarned;
            state.stats.totalCookiesAllTime += intEarned;
            subCookieAccumulator -= intEarned;
          }
        }

        const nowMs = Date.now();
        if (nowMs >= nextFishSpawnTimestamp) {
          spawnFlyingFish();
          nextFishSpawnTimestamp = nowMs + 1000 * getNextFishIntervalSec();
        }

        if (nowMs >= nextBoxSpawnTimestamp) {
          spawnSurpriseBox();
        }

        if (!nextCatMoodTimestamp || isNaN(nextCatMoodTimestamp)) {
          nextCatMoodTimestamp = nowMs + (25 + Math.random() * 20) * 1000;
        }

        if (!activeCatMood && !state.boosts.feverActive && nowMs >= nextCatMoodTimestamp) {
          triggerCatMoodEvent();
          nextCatMoodTimestamp = nowMs + (40 + Math.random() * 30) * 1000;
        }

        if (activeCatMood) {
          if (nowMs >= moodTimerEnd) {
            clearCatMoodVisuals();
            nextCatMoodTimestamp = nowMs + (40 + Math.random() * 30) * 1000;
          } else {
            if (typeof updateMoodStatusPill === 'function') updateMoodStatusPill();
          }
        }

        /* Учёт реального времени в игре (для «Паспорта пекарни») */
        state.stats.playTimeSeconds = (state.stats.playTimeSeconds || 0) + dt;

        /* «Скоростной заквас»: храним пиковый пассивный доход за забег */
        if (currentRate > (state.run.peakRate || 0)) {
          state.run.peakRate = currentRate;
        }

        saveAccumulator += dt;
        if (saveAccumulator >= 3.0) {
          saveAccumulator = 0;
          saveToLocal(state);
        }

        updateHudNumber(cookiesDisplay, state.run.cookies);
        rateDisplay.textContent = formatNumber(calculateTotalRate(state));
        const sleepTag = document.getElementById('sleep-rate-tag');
        if (sleepTag) {
          const isSleeping = activeCatMood === 'sleep' && nowMs < moodTimerEnd;
          sleepTag.style.display = isSleeping ? 'inline-flex' : 'none';
          if (isSleeping && !sleepTag.dataset.svgApplied) {
            sleepTag.innerHTML = ` ${getSvgIcon('cat_sleep', 13)} ${TT('sleepTag.text', '(Baking x2.5)')}`;
            sleepTag.dataset.svgApplied = 'true';
          }
        }

        const progress = Math.max(0, Math.min(100, state.boosts.feverProgress || 0));
        const offset = FEVER_CIRCUMFERENCE - (progress / 100) * FEVER_CIRCUMFERENCE;
        feverRingProgress.style.strokeDashoffset = String(offset);

        if (state.boosts.feverActive) {
          feverWrapper.classList.add('fever-active');
          feverWrapper.removeAttribute('data-fever-cooldown');
        } else {
          feverWrapper.classList.remove('fever-active');
          /* Патч 2.3: показываем остаток кулдауна шкалы (без новой вёрстки) */
          const cdLeft = (typeof getFeverCooldownRemaining === 'function') ? getFeverCooldownRemaining(state) : 0;
          if (cdLeft > 0) {
            feverWrapper.setAttribute('data-fever-cooldown', String(cdLeft));
            feverWrapper.setAttribute('aria-label', T('fever.ariaCooldown', { s: cdLeft }, 'Fever gauge cooling down: {s}s'));
          } else {
            feverWrapper.removeAttribute('data-fever-cooldown');
            feverWrapper.setAttribute('aria-label', TT('fever.ariaIdle', 'Pet the baker cat'));
          }
        }

        const expiry = state.boosts.adMultiplierExpiresAt || 0;
        if (expiry > nowMs) {
          btnAdBoost.classList.remove('inactive');
          adBoostTimer.textContent = formatTime(Math.floor((expiry - nowMs) / 1000), 'timer');
        } else {
          btnAdBoost.classList.add('inactive');
          adBoostTimer.textContent = TT('boost.activate', 'Activate');
        }

        if (activeTabId === 'prestige') {
          const runBaked = Math.max(state.run?.cookies || 0, state.run?.lifetimeCookiesRun || 0);
          const currentPrestige = state.meta?.prestigeCount || 0;
          const nextLocIdx = Math.min(currentPrestige + 1, LOCATIONS_CONFIG.length - 1);
          const nextLoc = LOCATIONS_CONFIG[nextLocIdx] || LOCATIONS_CONFIG[0];
          const isMaxBranch = currentPrestige >= LOCATIONS_CONFIG.length - 1;

          const inspectorLvl = state?.meta?.perks?.generous_inspector || 0;
          const discountMult = 1 - Math.min(0.40, inspectorLvl * 0.04);
          const targetReq = (typeof getPrestigeRequirement === 'function')
            ? getPrestigeRequirement(state)
            : Math.max(1, Math.floor(nextLoc.reqCookies * discountMult));

          const progressPct = Math.min(100, Math.max(0, Math.floor((runBaked / targetReq) * 100)));
          const neededToNext = Math.max(0, targetReq - runBaked);
          const rewardStars = calculatePrestigeReward(state);
          const canPrestige = rewardStars > 0;

          const barFill = document.getElementById('prestige-bar-fill');
          const progText = document.getElementById('prestige-progress-text');
          const progPct = document.getElementById('prestige-progress-pct');
          const doPrestigeBtn = document.getElementById('btn-do-prestige');
          const doPrestigeText = document.getElementById('btn-do-prestige-text');

          if (barFill) barFill.style.width = `${progressPct}%`;
          if (progText) progText.textContent = isMaxBranch ? TT('prestige.branchMax', 'Max level branch') : `${TT('prestige.needMore', 'To move:')} ${formatNumber(runBaked)} / ${formatNumber(targetReq)} (${progressPct}%)`;
          if (progPct) progPct.textContent = `${progressPct}%`;

          if (doPrestigeBtn) doPrestigeBtn.disabled = !canPrestige;
          if (doPrestigeText) {
            const label = isMaxBranch
              ? (canPrestige
                  ? `${getSvgIcon('crown', 15)} ${T('prestige.btnRepeat', { n: rewardStars }, 'Repeat move (+{n} Stars)')}`
                  : `${TT('prestige.needMore', 'To move:')} ${formatNumber(neededToNext)} ${getSvgIcon('cookie', 14)}`)
              : (canPrestige
                  ? `${getSvgIcon('crown', 15)} ${T('prestige.btnOpen', { name: T('loc.' + nextLoc.id, null, nextLoc.name), n: rewardStars }, 'Open “{name}” (+{n} Stars)')}`
                  : `${TT('prestige.needMore', 'To move:')} ${formatNumber(neededToNext)} ${getSvgIcon('cookie', 14)}`);
            setLabel(doPrestigeText, label);
          }
        }

        if (activeTabId === 'generators') {
          const cards = tabPanes.generators.querySelectorAll('.generator-card');
          cards.forEach((card) => {
            const btn = card.querySelector('.gen-buy-btn');
            if (!btn) return;
            const genId = btn.dataset.genId;
            if (!genId) return;

            /* Патч 3.2.13: тот же getBuyPlan, что и в renderGeneratorsList.
               Здесь не было ветки currentBatchMode === 'milestone', поэтому
               пофреймовый tick() каждые 16 мс сбрасывал «Бонус» на «+1» с
               одиночной ценой — кнопка «до вехи» выглядела нерабочей. */
            const plan = getBuyPlan(genId);
            const count = plan.countToBuy;
            const cost = plan.cost;
            const canAfford = plan.canBuy;

            btn.disabled = !canAfford;

            const countSpan = btn.querySelector('.btn-buy-count');
            const costSpan = btn.querySelector('.btn-buy-cost span');

            if (countSpan && countSpan.textContent !== `+${count}`) countSpan.textContent = `+${count}`;
            if (costSpan && costSpan.textContent !== formatNumber(cost)) costSpan.textContent = formatNumber(cost);

            if (canAfford) {
              card.classList.add('can-afford');
            } else {
              card.classList.remove('can-afford');
            }
          });
        }

        const clickCost = getClickUpgradeCost(state.run.clickLevel);
        if (state.run.cookies >= clickCost) {
          btnUpgradeClick.classList.add('can-afford');
        } else {
          btnUpgradeClick.classList.remove('can-afford');
        }

        requestAnimationFrame(tick);
      }

      requestAnimationFrame(tick);
    }

    window.ysdk = null;

    /* Патч 3.2.10: мост для тостов из рекламной обёртки (showRewardedAd живёт
       вне initGame, а showGenericToast — внутри). Регистрируется в initGame. */
    let adToastBridge = null;

    /* ===== Централизованный менеджер паузы и состояния геймплея =====
       Единственный источник правды для: GameplayAPI.start/stop, глушения звука,
       остановки игрового тика. Источники паузы:
       isPlatformPaused (game_api_pause), isAdOpen (любая реклама),
       isTabHidden (document.hidden), isWindowBlurred (blur окна),
       hasBlockingModal (открытая модалка). */
    const PauseManager = {
      isPlatformPaused: false,
      isAdOpen: false,
      isTabHidden: (typeof document !== 'undefined' && document.hidden === true),
      isWindowBlurred: false,
      hasBlockingModal: false,
      isGameplayActive: false,
      isMutedByPause: false,

      pauseReasons() {
        return !!(this.isPlatformPaused || this.isAdOpen || this.isTabHidden ||
          this.isWindowBlurred || this.hasBlockingModal);
      },

      isPaused() { return this.pauseReasons(); },

      updateGameplayAPI() {
        const shouldPause = this.pauseReasons();
        try {
          const gp = window.ysdk && window.ysdk.features && window.ysdk.features.GameplayAPI;
          if (!gp) return;
          if (shouldPause && this.isGameplayActive) {
            this.isGameplayActive = false;
            if (typeof gp.stop === 'function') gp.stop();
          } else if (!shouldPause && !this.isGameplayActive) {
            this.isGameplayActive = true;
            if (typeof gp.start === 'function') gp.start();
          }
        } catch (e) {}
      },

      applyAudio() {
        if (!SoundFX) return;
        if (this.pauseReasons()) {
          if (!this.isMutedByPause) {
            this.isMutedByPause = true;
            SoundFX.stopMusic();
            /* Патч 3.2.7: флаг паузы глушит AudioContext и запрещает его
               «будить» из playClick/playBuy/init, пока причина паузы жива. */
            if (typeof SoundFX.setContextPaused === 'function') SoundFX.setContextPaused(true);
            SoundFX.suspendAudio();
          }
        } else {
          this.isMutedByPause = false;
          if (typeof SoundFX.setContextPaused === 'function') SoundFX.setContextPaused(false);
          SoundFX.resumeAudio();
          if (!state.settings.musicMuted) {
            SoundFX.startMusic(false);
          }
        }
      },

      refresh() {
        this.updateGameplayAPI();
        this.applyAudio();
      },

      setPlatformPaused(v) { this.isPlatformPaused = !!v; this.refresh(); },
      setAdOpen(v) { this.isAdOpen = !!v; this.refresh(); },
      setTabHidden(v) { this.isTabHidden = !!v; this.refresh(); },
      setWindowBlurred(v) { this.isWindowBlurred = !!v; this.refresh(); },
      setBlockingModal(v) { this.hasBlockingModal = !!v; this.refresh(); },

      /** Проверка открытых модалок площадки */
      syncModalState() {
        const ids = ['settings-modal', 'achievements-modal', 'modal-fortune-wheel',
          'offline-modal', 'modal-box-reward', 'tutorial-modal', 'currencies-guide-modal'];
        let any = false;
        for (const id of ids) {
          const el = document.getElementById(id);
          if (!el) continue;
          const isHidden = el.classList.contains('hidden');
          /* Патч 5 (P1-3): скрытые шторки выпадают из порядка табуляции и из
             дерева доступности; открытая — наоборот, снимает aria-hidden/inert.
             inert ставим на саму шторку, а не на #app-root: модалки лежат ВНУТРИ
             #app-root, и inert на корне отрезал бы от фокуса саму открытую шторку. */
          if (isHidden) {
            if (el.getAttribute('aria-hidden') !== 'true') el.setAttribute('aria-hidden', 'true');
            if (!el.inert) el.inert = true;
            if (!el.hasAttribute('inert')) el.setAttribute('inert', '');
          } else {
            any = true;
            if (el.getAttribute('aria-hidden') !== null) el.removeAttribute('aria-hidden');
            if (el.inert) el.inert = false;
            if (el.hasAttribute('inert')) el.removeAttribute('inert');
          }
        }
        if (this.hasBlockingModal !== any) this.setBlockingModal(any);
      }
    };
    window.PauseManager = PauseManager;

    /* Патч 3: язык из платформы Яндекс Игр.
       ysdk.environment.i18n.lang главнее всего (даже ?lang= для localhost). */
    function applySdkLanguage(ysdkInstance) {
      let sdkLang = null;
      try {
        sdkLang = ysdkInstance?.environment?.i18n?.lang || null;
      } catch (e) { sdkLang = null; }
      if (!sdkLang) return false;
      const before = (window.I18N && I18N.getLang) ? I18N.getLang() : null;
      const next = window.I18N ? I18N.setLang(sdkLang) : null;
      if (next && next !== before) {
        /* Патч 3.2.1: полный перерендер только если игра уже стартовала.
           При медленном SDK игра успела запуститься по фолбэк-таймеру на языке
           navigator.language — тогда перерисовываем списки, достижения, магазин,
           гардероб, подписи и колесо фортуны на язык платформы.
           До старта перерисовывать нечего: initGame() сразу отрисует на новом языке. */
        if (gameBootstrapped) {
          try {
            if (typeof window.refreshUIAfterLangChange === 'function') window.refreshUIAfterLangChange();
          } catch (e) {}
        }
        return true;
      }
      return false;
    }
    window.applySdkLanguage = applySdkLanguage;

    /* Патч 3.2: язык платформы должен быть применён ДО первого рендера.
       Раньше bootstrap() синхронно вызывал initGame() -> весь интерфейс
       рисовался на ru, а applySdkLanguage() потом перерисовывал всё заново
       (и часть кешированных строк оставалась русской). */
    let gameBootstrapped = false;
    function startGameOnce() {
      if (gameBootstrapped) return;
      gameBootstrapped = true;
      initGame();
    }

    /* Патч 3.2.12. ХОЛОДНЫЙ СТАРТ БОЛЬШЕ НЕ ЖДЁТ SDK.
       ЧТО БЫЛО: bootstrap() при наличии /sdk.js звал только initYandexSDK(), а тот
       запускал startGameOnce() внутри YaGames.init().then(...). На медленной сети
       (SDK грузится 1.8-2 с) весь интерфейс, кот и кольцо Лихорадки были чёрным
       экраном до резолва промиса — при том что приложению от SDK нужны только
       язык, пауза и реклама.
       ЧТО СТАЛО: initGame() идёт первым кадром, SDK поднимается ПАРАЛЛЕЛЬНО и
       догоняет игру по факту: язык -> refreshUIAfterLangChange(), затем
       LoadingAPI.ready(). Все внешние вызовы обёрнуты таймаутом и catch. */
    const SDK_INIT_TIMEOUT_MS = 8000;

    function withTimeout(promise, ms, label) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error((label || 'timeout') + ' exceeded ' + ms + 'ms'));
        }, ms);
        Promise.resolve(promise).then(v => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(v);
        }, e => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(e);
        });
      });
    }

    function initYandexSDK() {
      if (typeof YaGames === 'undefined') return;
      let initPromise;
      try {
        initPromise = YaGames.init();
      } catch (e) {
        console.warn('SDK init threw:', e);
        return;
      }
      withTimeout(initPromise, SDK_INIT_TIMEOUT_MS, 'YaGames.init').then(ysdkInstance => {
        if (!ysdkInstance) return;
        window.ysdk = ysdkInstance;
        /* Язык платформы догоняет уже отрисованный интерфейс (applySdkLanguage сам
           вызывает refreshUIAfterLangChange, если игра уже стартовала). */
        try { applySdkLanguage(ysdkInstance); } catch (e) { console.warn('applySdkLanguage failed:', e); }
        /* Пауза звука и GameplayAPI по событиям платформы (требование модерации). */
        try {
          ysdkInstance.on('game_api_pause', () => {
            PauseManager.setPlatformPaused(true);
            if (typeof state !== 'undefined' && state) saveToLocal(state);
          });
          ysdkInstance.on('game_api_resume', () => {
            PauseManager.setPlatformPaused(false);
          });
        } catch (e) { console.warn('Yandex events init failed:', e); }
        /* Сообщаем платформе, что игра готова (для метрик каталога). */
        try { ysdkInstance.features?.LoadingAPI?.ready?.(); } catch (e) {}
        /* Старт гейплея: только если нет открытой модалки/паузы/скрытой вкладки */
        try {
          PauseManager.syncModalState();
          PauseManager.updateGameplayAPI();
        } catch (e) {}
        /* Sticky-баннер: показываем только на окнах >=700 px по высоте. */
        try { syncStickyBanner(); } catch (e) {}
      }).catch(err => {
        /* SDK не поднялся (адблокер, обрыв, таймаут) — игра уже работает локально. */
        console.warn('SDK init failed:', err);
      });
    }

    /* ===== Реклама: жёсткий in-flight lock ===== */
    let adBusy = false;
    window.isAdBusy = () => adBusy; // диагностика для E2E-проверок

    function releaseAdLock() {
      adBusy = false;
      PauseManager.setAdOpen(false);
      PauseManager.syncModalState();
      /* Явный пересчёт GameplayAPI: реклама — это пауза геймплея,
         после неё платформа обязана получить start(). */
      try { PauseManager.updateGameplayAPI(); } catch (e) {}
    }

    /* ===== Кулдауны и метки рекламы =====
       Метки лежат в sessionStorage: F5 внутри вкладки больше не обнуляет
       180-секундный кулдаун интерстишела и 45-секундную паузу после Rewarded.
       Все обращения к хранилищу — в try/catch (приватный режим, cookie-бан). */
    const ADS_STORAGE_KEY = 'koto-bakery.ads.v1';
    const FULLSCREEN_COOLDOWN_MS = 180000;      // 180 c между интерстишелами
    const REWARDED_GUARD_MS = 45000;            // 45 c пауза после любого Rewarded
    const LOCATION_AD_SESSION_MS = 120000;      // 120 c активной вкладки до рекламы на переезде
    const STICKY_BANNER_MIN_HEIGHT = 700;       // px: ниже — компактный мобильный, баннер прячем

    let lastFullscreenAdAt = 0;
    let lastRewardedAt = 0;

    function loadAdMarks() {
      try {
        const raw = window.sessionStorage.getItem(ADS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        const fs = Number(parsed.lastFullscreenAdAt);
        const rw = Number(parsed.lastRewardedAt);
        if (Number.isFinite(fs) && fs > lastFullscreenAdAt) lastFullscreenAdAt = fs;
        if (Number.isFinite(rw) && rw > lastRewardedAt) lastRewardedAt = rw;
      } catch (e) {}
    }

    function saveAdMarks() {
      try {
        window.sessionStorage.setItem(ADS_STORAGE_KEY, JSON.stringify({
          lastFullscreenAdAt,
          lastRewardedAt
        }));
      } catch (e) {}
    }

    function markFullscreenShown() {
      lastFullscreenAdAt = Date.now();
      saveAdMarks();
    }

    function markRewardedShown() {
      lastRewardedAt = Date.now();
      saveAdMarks();
    }

    loadAdMarks();

    /* Время жизни текущей вкладки. Нужен для гейта 120 c на переезде:
       свежезагруженный игрок не должен получать интерстишел на первой же смене. */
    let pageStartedAt = 0;
    try { pageStartedAt = performance.now(); } catch (e) { pageStartedAt = 0; }
    function activeSessionMs() {
      try { return Math.max(0, performance.now() - pageStartedAt); } catch (e) { return 0; }
    }

    /* Патч 3.2.10 + 3.3. ЕДИНАЯ и СТРОГАЯ обёртка Rewarded-рекламы.
       ЧТО БЫЛО НЕ ТАК:
       1) офлайн-x2 вообще не звал рекламу — начислял doubleEarned сразу
          (см. btnClaimOfflineDouble.onclick);
       2) ветка "else" при отсутствии ysdk/adv крутила локальный мок на 1 c и
          ВЫЗЫВАЛА onSuccess — то есть бесплатная награда во ВСЕХ точках
          (буст x2, +2ч, клад, колесо), когда SDK не поднялся (офлайн/адблокер);
       3) onClose никак не проверял rewarded, а флаг rewarded объявлялся и не
          использовался: досрочное закрытие ролика молча отдавало награду.
       ЧТО СТАЛО:
       - награда выдаётся СТРОГО из onRewarded и ровно один раз;
       - onClose без onRewarded, onError, отсутствие ysdk/adv — награды НЕТ,
         показывается локализованный тост, вызывается onError (если передан);
       - пауза/мьют на onOpen (PauseManager.setAdOpen(true) → applyAudio),
         снятие флагов и возврат звука строго в finish() на onClose/onError;
       - Патч 3.3: onOffline-обработчик (если платформа сообщит об офлайне),
         страховка от синхронного throw и rejected Promise, метка lastRewardedAt
         в sessionStorage. */
    function showRewardedAd(onSuccess, onError) {
      if (adBusy) return;
      adBusy = true;
      let rewarded = false;
      let finished = false;
      let adWatchdog = null;

      const toastBanner = (icon, badge, title, reward) => {
        try {
          if (typeof adToastBridge === 'function') adToastBridge(icon, badge, title, reward);
        } catch (e) {}
      };

      /* Патч 5 (P0-1): идемпотентный settle + страховочный таймер на случай,
         когда платформа прислала onOpen, а onClose/onError не пришёл вовсе
         (убитый плеер, обрыв сети). Иначе adBusy и isAdOpen залипают навсегда. */
      const clearWatchdog = () => {
        if (adWatchdog) { clearTimeout(adWatchdog); adWatchdog = null; }
      };

      const finish = (err) => {
        if (finished) return;
        finished = true;
        clearWatchdog();
        /* Ролик реально смотрели (был onRewarded) — фиксируем метку для 45 c паузы. */
        if (rewarded) markRewardedShown();
        releaseAdLock();
        if (err && onError) { try { onError(err); } catch (e) {} }
      };

      try {
        if (window.ysdk && window.ysdk.adv && typeof window.ysdk.adv.showRewardedVideo === 'function') {
          const callbacks = {
            onOpen: () => {
              if (finished) return;
              PauseManager.setAdOpen(true);
              PauseManager.updateGameplayAPI();
              if (!adWatchdog) {
                adWatchdog = setTimeout(() => {
                  adWatchdog = null;
                  console.warn('Rewarded ad watchdog fired: onClose missing');
                  finish(new Error('ad_timeout'));
                }, 90000);
              }
            },
            onRewarded: () => {
              if (rewarded) return;
              rewarded = true;
              /* Ролик досмотрен: 45 c защита от Interstitial, даже если onClose задержится. */
              markRewardedShown();
              if (onSuccess) { try { onSuccess(); } catch (e) {} }
            },
            onClose: () => {
              clearWatchdog();
              if (!rewarded) {
                /* Ролик закрыт досрочно — награда не положена. */
                toastBanner(getSvgIcon('video_cam', 22),
                  TT('ad.notCompletedBadge', 'Video not finished'),
                  TT('ad.notCompletedTitle', 'No reward given'),
                  TT('ad.notCompletedReward', 'Watch the ad to the end'));
                finish(new Error('ad_not_completed'));
                return;
              }
              finish(null);
            },
            onError: (err) => {
              clearWatchdog();
              console.warn('Rewarded ad error:', err);
              toastBanner(getSvgIcon('video_cam', 22),
                TT('ad.unavailableBadge', 'Ad unavailable'),
                TT('ad.unavailableTitle', 'Could not play the video'),
                TT('ad.unavailableReward', 'Check your connection or disable your ad blocker'));
              finish(err || new Error('ad_error'));
            }
          };
          if (typeof callbacks.onOffline !== 'function') {
            /* Платформа сообщила об офлайне: ролика нет → награды нет, но adBusy,
               isAdOpen и GameplayAPI обязаны освободиться немедленно. finish() идемпотентен. */
            callbacks.onOffline = () => {
              toastBanner(getSvgIcon('video_cam', 22),
                TT('ad.unavailableBadge', 'Ad unavailable'),
                TT('ad.unavailableTitle', 'Could not play the video'),
                TT('ad.unavailableReward', 'Check your connection or disable your ad blocker'));
              finish(new Error('ad_offline'));
            };
          }
          const request = window.ysdk.adv.showRewardedVideo({ callbacks });
          /* Страховка от rejected Promise: часть версий SDK возвращает Promise. */
          if (request && typeof request.catch === 'function') {
            request.catch(err => {
              if (finished) return;
              console.warn('Rewarded ad rejected:', err);
              finish(err || new Error('ad_rejected'));
            });
          }
        } else {
          /* SDK/adv недоступен (офлайн, адблокер, черновик): бесплатной награды
             НЕТ — раньше здесь был мок, который отдавал onSuccess через 1 c. */
          toastBanner(getSvgIcon('video_cam', 22),
            TT('ad.unavailableBadge', 'Ad unavailable'),
            TT('ad.unavailableTitle', 'Could not play the video'),
            TT('ad.unavailableReward', 'Check your connection or disable your ad blocker'));
          finish(new Error('ad_unavailable'));
        }
      } catch (e) {
        // Синхронное исключение при вызове рекламы — не зависаем
        toastBanner(getSvgIcon('video_cam', 22),
          TT('ad.unavailableBadge', 'Ad unavailable'),
          TT('ad.unavailableTitle', 'Could not play the video'),
          TT('ad.unavailableReward', 'Check your connection or disable your ad blocker'));
        finish(e);
      }
    }

    /* ===== Interstitial: логические паузы (переезд, оффлайн, смена локации) =====
       Метка lastFullscreenAdAt пишется ТОЛЬКО когда реклама реально показалась:
       ошибка, офлайн-SDK и watchdog кулдаун не сжигают. */
    function showFullscreenAdv(onClose, onError) {
      if (adBusy) { if (onClose) { try { onClose(false); } catch (e) {} } return; }
      adBusy = true;
      let finished = false;
      let fsWatchdog = null;
      let opened = false;
      let confirmedShown = false;
      const clearWatchdog = () => {
        if (fsWatchdog) { clearTimeout(fsWatchdog); fsWatchdog = null; }
      };
      const finish = (cbArg, err) => {
        if (finished) return;
        finished = true;
        clearWatchdog();
        if (!err && (opened || confirmedShown)) markFullscreenShown();
        releaseAdLock();
        if (err && onError) { try { onError(err); } catch (e) {} }
        else if (onClose) { try { onClose(cbArg); } catch (e) {} }
      };
      try {
        if (window.ysdk && window.ysdk.adv && typeof window.ysdk.adv.showFullscreenAdv === 'function') {
          const callbacks = {
            onOpen: () => {
              if (finished) return;
              opened = true;
              PauseManager.setAdOpen(true);
              PauseManager.updateGameplayAPI();
              if (!fsWatchdog) {
                fsWatchdog = setTimeout(() => {
                  fsWatchdog = null;
                  console.warn('Fullscreen ad watchdog fired: onClose missing');
                  finish(null, new Error('ad_timeout'));
                }, 45000);
              }
            },
            onClose: (wasShown) => {
              clearWatchdog();
              if (wasShown !== false) confirmedShown = true;
              finish(wasShown, null);
            },
            onError: (err) => {
              clearWatchdog();
              console.warn('Fullscreen ad error:', err);
              finish(null, err || new Error('ad_error'));
            }
          };
          if (typeof callbacks.onOffline !== 'function') {
            callbacks.onOffline = () => {
              /* Офлайн: показа не было — кулдаун НЕ сжигаем, но lock и пауза снимаются. */
              finish(false, new Error('ad_offline'));
            };
          }
          const request = window.ysdk.adv.showFullscreenAdv({ callbacks });
          if (request && typeof request.catch === 'function') {
            request.catch(err => finish(null, err || new Error('ad_rejected')));
          }
        } else {
          finish(false, null);
        }
      } catch (e) {
        finish(null, e);
      }
    }

    function canShowFullscreenNow() {
      const now = Date.now();
      if (window.isAdBusy && window.isAdBusy()) return false;
      if ((now - lastFullscreenAdAt) < FULLSCREEN_COOLDOWN_MS) return false;
      if ((now - lastRewardedAt) < REWARDED_GUARD_MS) return false;
      return true;
    }

    /* Общий хелпер мягких точек Interstitial: уважает 180 c кулдаун, 45 c паузу
       после Rewarded и (по запросу) минимальный возраст вкладки.
       Никаких таймеров: вызывается ТОЛЬКО из логических пауз (переезд/оффлайн/локация). */
    function maybeShowFullscreenAd(opts) {
      const o = opts || {};
      if (!canShowFullscreenNow()) return false;
      if (o.minSessionMs && activeSessionMs() < o.minSessionMs) return false;
      showFullscreenAdv(o.onClose, o.onError);
      return true;
    }

    /* ===== Адаптивный sticky-баннер =====
       Показываем только на высоких окнах (>=700 px: десктоп 1280x720 и смартфоны 390x844).
       На компактном мобильном 360x640 и в мобильном ландшафте баннер прячем, чтобы
       не сжимать список пекарей. Все вызовы SDK — в try/catch, без SDK — no-op.
       bannerWanted + token защищают от гонок на быстрых resize. */
    let bannerWanted = false;
    let bannerInitDone = false;
    let bannerSyncToken = 0;

    function hideStickyBannerSafe(adv) {
      try {
        if (adv && typeof adv.hideBannerAdv === 'function') {
          const p = adv.hideBannerAdv();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (e) {}
    }

    function syncStickyBanner() {
      try {
        const adv = window.ysdk && window.ysdk.adv;
        if (!adv) return;
        const want = (window.innerHeight || 0) >= STICKY_BANNER_MIN_HEIGHT;
        if (bannerInitDone && bannerWanted === want) return;
        bannerInitDone = true;
        bannerWanted = want;
        const token = ++bannerSyncToken;
        if (!want) {
          hideStickyBannerSafe(adv);
          return;
        }
        if (typeof adv.getBannerAdvStatus !== 'function' || typeof adv.showBannerAdv !== 'function') return;
        let statusReq = null;
        try { statusReq = adv.getBannerAdvStatus(); } catch (e) { statusReq = null; }
        Promise.resolve(statusReq).then(status => {
          /* Пока ждали ответ, окно успело стать компактным — показ отменяем. */
          if (token !== bannerSyncToken || !bannerWanted) return;
          if (status && status.stickyAdvIsShowing) return;
          try {
            const p = adv.showBannerAdv();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (e) {}
        }).catch(() => {});
      } catch (e) {}
    }

    // Экспорт рекламных функций для других модулей (Фаза 5)
    window.showRewardedAd = showRewardedAd;
    window.showFullscreenAdv = showFullscreenAdv;
    window.canShowFullscreenNow = canShowFullscreenNow;
    window.maybeShowFullscreenAd = maybeShowFullscreenAd;
    window.syncStickyBanner = syncStickyBanner;

    function bootstrap() {
      /* Патч 3.2.12: первый рендер НЕ ждёт YaGames.init().
         initGame() запускается сразу при готовности DOM — кот, кольцо и шкала
         Лихорадки появляются на первом же кадре независимо от скорости SDK.
         SDK поднимается параллельно в фоне: когда ответит, он подменит язык
         (refreshUIAfterLangChange) и вызовет LoadingAPI.ready(). */
      /* Sticky-баннер адаптивный: показываем только на высоких окнах (>=700 px),
         поэтому пересчитываем его на resize и при смене ориентации. */
      try {
        window.addEventListener('resize', () => { syncStickyBanner(); });
        window.addEventListener('orientationchange', () => { syncStickyBanner(); });
      } catch (e) {}
      startGameOnce();
      if (typeof YaGames !== 'undefined') {
        initYandexSDK();
      } else {
        document.querySelector('script[src="/sdk.js"]')?.addEventListener('load', initYandexSDK, { once: true });
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
      bootstrap();
    }
  })();
