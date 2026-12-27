"""Run with python -B scripts/smoke.py using a local Playwright Chromium install."""
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("SMOKE_OUT", Path(os.environ["TEMP"]) / "astra_bakery_mobfix"))
SDK = b"""
window.sdkEvents = {};
window.YaGames = {init: async () => ({
  environment: {i18n: {lang: document.documentElement.lang}},
  on: (name, fn) => { sdkEvents[name] = fn },
  features: {LoadingAPI: {ready() { window.sdkReady = (window.sdkReady || 0) + 1 }}}
})};
"""


class LocalServer(ThreadingHTTPServer):
    request_queue_size = 64


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/sdk.js":
            return super().do_GET()
        self.server.pending.set()
        self.server.release.wait(15)
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript")
        self.send_header("Content-Length", str(len(SDK)))
        self.end_headers()
        self.wfile.write(SDK)


def run(browser, server, w, h, lang):
    name = f"{w}x{h}-{lang}"
    origin = f"http://127.0.0.1:{server.server_port}/"
    server.pending.clear()
    server.release.clear()
    errors, requests = [], []
    context = browser.new_context(viewport={"width": w, "height": h}, locale=lang,
                                  is_mobile=w < 768, has_touch=w < 768, service_workers="block")

    def local_only(route):
        url = route.request.url
        if not url.startswith(origin):
            errors.append(f"external {url}")
            return route.abort()
        requests.append(urlsplit(url).path[1:] or "index.html")
        route.continue_()

    context.route("**/*", local_only)
    page = context.new_page()
    page.set_default_timeout(7000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("requestfailed", lambda r: errors.append(f"{r.url} {r.failure}"))
    page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    page.add_init_script("""
      window.sectors = [];
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
        const result = drawImage.call(this, image, ...args);
        if (this.canvas.id === 'fortune-wheel-canvas' &&
            image.src.includes('/wheel_center_cap.webp')) {
          const [x, y, w, h] = args;
          window.capCentered = Math.abs(x + w/2 - this.canvas.width/2) < 0.1 &&
                               Math.abs(y + h/2 - this.canvas.height/2) < 0.1;
        }
        return result;
      };
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, ...rest) {
        if (this.canvas.id === 'fortune-wheel-canvas') sectors.push(text);
        return draw.call(this, text, ...rest);
      };
      requestAnimationFrame(function firstFrame() {
        if (!window.state) return requestAnimationFrame(firstFrame);
        window.frame = {time: performance.now(), beforeSdk: !window.YaGames,
          cat: document.querySelector('#cat-eyes-awake').getBoundingClientRect().width,
          ring: document.querySelector('#fever-ring-progress').getBoundingClientRect().width,
          cards: document.querySelectorAll('.generator-card').length};
      });
    """)

    def zone(label, selector):
        bounds = page.eval_on_selector_all(selector, """nodes => {
          const rects = nodes.map(n => n.getBoundingClientRect());
          const x = Math.max(0, Math.floor(Math.min(...rects.map(r => r.left))) - 7);
          const y = Math.max(0, Math.floor(Math.min(...rects.map(r => r.top))) - 7);
          return {x, y,
            width: Math.min(innerWidth, Math.ceil(Math.max(...rects.map(r => r.right))) + 7) - x,
            height: Math.min(innerHeight, Math.ceil(Math.max(...rects.map(r => r.bottom))) + 7) - y};
        }""")
        page.screenshot(path=OUT / f"{name}-zone-{label}.png", clip=bounds, animations="disabled")

    def check_hand():
        # Both endpoints bound the full diagonal translation, including the return trip.
        result = page.evaluate("""() => {
          const hand = document.querySelector('#currency-tutorial-hand');
          const cat = document.querySelector('#fever-wrapper').getBoundingClientRect();
          const currencies = hand.parentElement.getBoundingClientRect();
          const lane = document.querySelector('.bonus-layer').getBoundingClientRect();
          const animation = hand.getAnimations().find(a => a.animationName === 'fingerTapDiagonal');
          const rect = r => [r.x, r.y, r.width, r.height].map(n => +n.toFixed(2));
          const samples = [];
          const initial = animation?.currentTime;
          animation?.pause();
          for (const fraction of animation ? [0, 1] : [0]) {
            if (animation) animation.currentTime = fraction * animation.effect.getTiming().duration;
            const r = hand.getBoundingClientRect();
            const gap = Math.max(cat.left - r.right, cat.top - r.bottom);
            samples.push({hand: rect(r), gap, currencyGap: r.top - currencies.bottom,
              laneGap: Math.max(lane.left - r.right, lane.top - r.bottom)});
          }
          if (animation) {
            animation.currentTime = initial;
            animation.play();
          }
          return {events: getComputedStyle(hand).pointerEvents, cat: rect(cat), samples};
        }""")
        assert result["events"] == "none", (name, result)
        assert all(s["gap"] >= 3 and s["currencyGap"] >= 0 and s["laneGap"] >= 0
                   for s in result["samples"]), (name, result)
        assert len(result["samples"]) == 2, (name, result)

    def hud_layout():
        return page.eval_on_selector_all(
            ".top-bar, .currency-badge, .main-cookies-wrap, .top-bar-actions button, "
            "#btn-ad-boost, .side-widgets-stack button, #fever-wrapper, #purr-combo-wrap, "
            "#btn-upgrade-click, .panel-content-scroll, .generator-card:first-child",
            """nodes => nodes.map(n => {
              const {x,y,width,height} = n.getBoundingClientRect();
              return [n.id || n.className, x,y,width,height];
            })""")

    def check_hud(view):
        problems = page.evaluate("""() => {
          const problems = [];
          const visible = selector => [...document.querySelectorAll(selector)]
            .filter(el => el.getClientRects().length);
          const name = el => el.id || el.className;
          function bounds(selector) {
            const items = visible(selector);
            items.forEach((el, i) => {
              const a = el.getBoundingClientRect();
              if (a.x < -0.5 || a.y < -0.5 || a.right > innerWidth + .5 || a.bottom > innerHeight + .5)
                problems.push([name(el), 'out of viewport']);
              for (const other of items.slice(i + 1)) {
                const b = other.getBoundingClientRect();
                const toast = [el, other].some(node => node.matches('.toast-card'));
                // Only the non-interactive score cell may be covered on phones.
                if (toast && innerWidth < 768 && [el, other].some(n => n.matches('.main-cookies-wrap')))
                  continue;
                if (toast && Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom)
                    < (innerWidth < 768 ? 4 : 8))
                  problems.push([name(el), name(other), 'toast gap']);
                if (Math.min(a.right,b.right) - Math.max(a.left,b.left) > .5 &&
                    Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > .5)
                  problems.push([name(el), name(other)]);
              }
            });
          }
          bounds('.currency-badge, #currency-tutorial-hand, .main-cookies-wrap, .top-bar-actions button, ' +
            '.ad-boost-pill, .side-widgets-stack button, #location-badge, #cat-mood-bubble, ' +
            '#fever-wrapper, #purr-combo-wrap, #btn-upgrade-click, .bottom-panel, .toast-card:not(.hidden), #mystery-box');
          if (visible('#btn-ad-boost .ad-badge-video svg').length !== 1)
            problems.push(['camera', 'missing']);
          for (const badge of visible('.ad-badge-video')) {
            const a = badge.getBoundingClientRect();
            const b = badge.querySelector('svg').getBoundingClientRect();
            if (Math.abs(a.x-b.x+(a.width-b.width)/2)>1 || Math.abs(a.y-b.y+(a.height-b.height)/2)>1)
              problems.push(['camera', 'off center']);
          }
          bounds('#currency-tutorial-hand, #cat-head-layer, #cat-mood-bubble, #location-badge');
          if (innerWidth < 768) {
            for (const card of visible('.toast-card')) {
              const r = card.getBoundingClientRect();
              const score = document.querySelector('.main-cookies-wrap').getBoundingClientRect();
              if (r.height < 28 || r.height > 32 || r.top < score.top || r.bottom > score.bottom ||
                  r.left < score.left || r.right > score.right || getComputedStyle(card).pointerEvents !== 'none')
                problems.push(['toast bounds', r]);
            }
          }
          bounds('.upgrade-paw, .btn-title > span, .btn-cost');
          bounds('#combo-badge, .purr-combo-bar-bg, #purr-combo-label');
          bounds('.tab-btn, .batch-selector:not(.invisible) .batch-btn');
          for (const el of visible('.currency-badge, #cookies-display, .main-cookies-wrap, .rate-counter, ' +
            '#btn-ad-boost, .widget-caption, #cat-mood-bubble, #purr-combo-wrap, #btn-upgrade-click, ' +
            '.btn-title > span, .btn-cost, .tab-btn')) {
            if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
              problems.push([name(el), 'clipped', el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight]);
          }
          return problems;
        }""")
        assert not problems, (name, view, problems)

    def check(view):
        page.wait_for_function("""Array.from(document.images).filter(i => i.getAttribute('src'))
            .every(i => i.complete && i.naturalWidth > 0)""")
        bad = page.evaluate("""() => {
          const elements = [document.documentElement, ...document.querySelectorAll(
            '#app-root,.panel-content-scroll,.tab-pane.active,.tabs-nav,.modal-backdrop:not(.hidden) > div')];
          return elements.filter(el => el.scrollWidth > el.clientWidth + 1)
            .map(el => [el.className,el.scrollWidth,el.clientWidth]);
        }""")
        assert not bad, (name, view, bad)
        assert not errors, (name, view, errors)
        page.screenshot(path=OUT / f"{name}-{view}.png", animations="disabled")

    try:
        page.goto(origin, wait_until="domcontentloaded")
        page.wait_for_function("window.frame")
        frame = page.evaluate("window.frame")
        assert frame["beforeSdk"] and min(frame["cat"], frame["ring"]) > 0 and frame["cards"] == 12, frame
        assert page.evaluate("I18N.getLang()") == lang
        assert page.evaluate("""Object.values(I18N.dict).every(d => Object.keys(d).length === 389 &&
            Object.keys(I18N.dict.ru).every(k => k in d))""")
        page.wait_for_function("""performance.getEntriesByType('resource').some(
              r => r.name.includes('/bg/bg_loc_0.webp'))""")
        fonts = page.evaluate("""async () => {
          await document.fonts.ready;
          return {family: getComputedStyle(document.body).fontFamily,
            loaded: [...document.fonts].some(f => f.family === 'Nunito' && f.status === 'loaded'),
            bad: [...document.querySelectorAll('body,body *')].some(n =>
              /cursive|fantasy/i.test(getComputedStyle(n).fontFamily))};
        }""")
        assert fonts["loaded"] and fonts["family"].startswith("Nunito") and not fonts["bad"], (name, fonts)
        assert "fonts/Nunito-Black.woff2" in requests, (name, requests)
        check_hand()
        check("start")
        check_hud("start")
        scroll = page.locator(".panel-content-scroll").evaluate("""el => {
          const list = el.getBoundingClientRect();
          const full = [...el.querySelectorAll('.generator-card')].filter(n => {
            const r = n.getBoundingClientRect();
            return r.top >= list.top && r.bottom <= list.bottom;
          }).length;
          el.scrollTop = el.scrollHeight;
          const result = [el.clientHeight, el.scrollTop, full];
          el.scrollTop = 0;
          return result;
        }""")
        if w < 768:
            assert scroll[0] >= (210 if h >= 760 else 180) and scroll[1] > 0 and scroll[2] >= 2, (name, scroll)
        assert page.locator("#currency-tutorial-hand").is_visible()
        assert page.evaluate("""() => {
          const cap = document.querySelector('#cat-head-layer');
          const body = document.querySelector('#cat-eyes-awake');
          const badges = [...document.querySelectorAll('.widget-caption')];
          return cap.offsetParent === body.offsetParent && badges.length === 2 &&
            badges.every(el => el.getBoundingClientRect().right <= innerWidth &&
              el.scrollWidth <= el.clientWidth + 1);
        }""")
        zone("currencies", ".top-bar-currencies, #currency-tutorial-hand")
        zone("actions", ".top-bar-actions")
        zone("cat", "#fever-wrapper")
        zone("widgets", ".side-widgets-stack, .widget-caption")
        assert server.pending.is_set() and not page.evaluate("!!window.YaGames")
        initial = set(requests) - {"sdk.js"}
        art = {p for p in initial if p.endswith(".webp")}
        assert {p for p in art if "/bg/" in p} == {"assets/bg/bg_loc_0.webp"}
        assert not any("/shop/" in p or "/perks/" in p or "/objects/" in p for p in art)
        assert {p for p in art if "/wardrobe/" in p} == {"assets/wardrobe/chef_hat_1.webp"}
        assert {"assets/ui/" + s + ".webp" for s in
                ("btn_treasure", "btn_timelapse", "tutorial_hand")} <= art
        assert "assets/ui/wheel_center_cap.webp" not in art
        assert page.evaluate("STORAGE_KEY") == "koto_bakery_standalone_v52"
        page.evaluate("""() => {
          state.settings.soundMuted = state.settings.musicMuted = true;
          window.images = [...document.querySelectorAll('#app-root img')];
        }""")
        start_count = len(requests)
        for _ in range(3):
            page.click("#fever-wrapper")
        assert page.evaluate("state.stats.totalClicks === 3 && images.every(i => i.isConnected)")
        assert not requests[start_count:], requests[start_count:]
        check_hud("combo")
        # Unlock one achievement per tap so the real stack and timers are exercised.
        baseline = hud_layout()
        for count, stats in enumerate(({"totalClicks": 99}, {"totalClicks": 999},
                                       {"totalCookiesAllTime": 10000}), start=1):
            page.evaluate("stats => Object.assign(state.stats, stats)", stats)
            page.click("#fever-wrapper")
            page.wait_for_selector(f".toast-stack > .toast-card:nth-child({count})")
            visible = min(count, 2) if w < 768 else count
            assert page.locator(".toast-card:visible").count() == visible, (name, count)
            layout = hud_layout()
            assert layout == baseline, (name, count, baseline, layout)
            check_hud(f"{count} toasts")
        check_hand()
        page.wait_for_selector(".toast-card:visible", state="hidden")
        assert hud_layout() == baseline, (name, "after toasts", baseline, hud_layout())
        server.release.set()
        page.wait_for_function("window.sdkReady === 1")
        page.click(".currency-badge.yarn")
        page.wait_for_selector("#currency-tutorial-hand", state="hidden")
        page.click("#btn-close-currencies-guide")
        assert page.evaluate("state.tutorials.currenciesSeen")
        page.evaluate("sdkEvents.game_api_pause()")
        assert page.evaluate("PauseManager.isPaused()")
        page.evaluate("sdkEvents.game_api_resume()")
        assert not page.evaluate("PauseManager.isPaused()")
        page.evaluate("""() => {
          state.run.cookies = 1e5;
          Object.assign(state.meta, {stars:100, fish:100, yarn:1000});
          refreshUIAfterLangChange();
        }""")
        page.click("#btn-upgrade-click")
        assert page.evaluate("""state.run.clickLevel === 2 && state.run.cookies === 1e5 - 15 &&
            JSON.parse(localStorage.getItem(STORAGE_KEY)).run.clickLevel === 2 &&
            document.querySelector('#click-cost-display').textContent === formatNumber(getClickUpgradeCost(2))""")
        page.click('[data-gen-id="lapkolap"]')
        assert page.evaluate("state.run.generators.lapkolap === 1")
        for tab in ("prestige", "shop", "wardrobe"):
            page.click(f'[data-tab="{tab}"]')
            page.click("#btn-close-tutorial")
            assert page.locator(f"#tab-content-{tab}.active").is_visible()
            check(tab)
            if tab == "prestige":
                page.click('[data-perk="start_van"] button')
                assert page.evaluate("state.meta.perks.start_van === 1")
            if tab == "shop":
                page.click("#btn-shop-catnip")
                assert page.evaluate("state.meta.shop.catnip === 1 && state.meta.fish === 97")
        page.click('[data-skin-id="ginger"]')
        page.click('[data-item="glasses_cool"] button')
        page.click("#slot-tab-neck")
        page.click('[data-item="bell_collar"] button')
        assert page.evaluate("""() => {
          const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)).meta.wardrobe;
          return saved.equippedHead === 'glasses_cool' && saved.equippedNeck === 'bell_collar'
            && saved.selectedSkin === 'ginger' && [...document.querySelectorAll('#cat-svg img')]
              .every(i => getComputedStyle(i).pointerEvents === 'none');
        }""")
        check("outfit")
        page.click('[data-tab="generators"]')
        page.wait_for_function("document.querySelector('#achievement-toast').classList.contains('hidden')")
        page.click("#btn-open-wheel")
        page.wait_for_function("PauseManager.hasBlockingModal")
        page.wait_for_function("window.capCentered")
        assert page.evaluate("""() => {
          const rows = sectors.slice(-16);
          return rows.length === 16 && rows.every(Boolean) &&
            Array.from({length: 8}, (_, i) => rows.slice(i*2, i*2+2).join(' '))
              .every((label, i) => label === I18N.t('wheel.s'+(i+1)));
        }""")
        fit = page.evaluate("""() => {
          const modal = document.querySelector('#modal-fortune-wheel');
          const card = modal.querySelector('.wheel-modal-card');
          const disc = modal.querySelector('canvas');
          const area = modal.getBoundingClientRect();
          const pad = getComputedStyle(modal);
          const rect = card.getBoundingClientRect();
          const parts = [...card.querySelectorAll('button, .wheel-stage-container, .wheel-frame, canvas')]
            .map(el => el.getBoundingClientRect());
          return {
            fitsH: rect.left >= area.left + parseFloat(pad.paddingLeft) - 1 &&
              rect.right <= area.right - parseFloat(pad.paddingRight) + 1 &&
              card.scrollWidth <= card.clientWidth && parts.every(p => p.left >= rect.left && p.right <= rect.right),
            fitsV: rect.top >= area.top + parseFloat(pad.paddingTop) - 1 &&
              rect.bottom <= area.bottom - parseFloat(pad.paddingBottom) + 1 &&
              card.scrollHeight <= card.clientHeight && parts.every(p => p.top >= rect.top && p.bottom <= rect.bottom),
            diameter: modal.querySelector('.wheel-frame').offsetWidth,
            sharp: disc.width === disc.height && disc.width >= disc.clientWidth * devicePixelRatio - 1
          };
        }""")
        assert fit["fitsH"] and fit["fitsV"] and fit["diameter"] > 270 and fit["sharp"], (name, fit)
        check("wheel")
        zone("wheel", ".wheel-modal-card")
        assert page.evaluate("""['.wheel-frame','.wheel-arrow-pointer'].every(s =>
          document.querySelector(s).naturalWidth > 0)""")
        page.click("#btn-spin-wheel")
        assert page.evaluate("""() => {
          const angle = parseFloat(document.querySelector('#fortune-wheel-canvas').style.transform.slice(7));
          return angle >= 7*360 && angle % 45 === 22.5;
        }""")
        page.click("#btn-claim-box-reward", timeout=9500)
        page.wait_for_function("!PauseManager.isPaused()")
        page.click("#btn-open-wheel")
        page.wait_for_function("PauseManager.hasBlockingModal")
        assert page.evaluate("document.querySelector('#spin-wheel-btn-text').textContent === I18N.t('wheel.spinAd')")
        page.click("#btn-close-wheel")
        page.wait_for_function("!PauseManager.isPaused()")
        page.reload(wait_until="load")
        page.wait_for_function("window.sdkReady === 1")
        assert page.evaluate("""state.meta.wardrobe.selectedSkin === 'ginger' &&
          state.meta.wardrobe.equippedNeck === 'bell_collar' && state.boosts.lastFreeWheelSpinTime > 0""")
        check("restored")
        assert page.locator("#currency-tutorial-hand").is_hidden()
        if w == 1280 and lang == "ru":
            for i in range(1, 6):
                page.evaluate("""i => {
                  state.meta.prestigeCount = i;
                  const item = LOCATIONS_CONFIG[i].rewardItem;
                  Object.assign(state.meta.wardrobe, {equippedHead:item.head,equippedNeck:item.neck});
                  refreshUIAfterLangChange();
                }""", i)
                page.wait_for_function("""i => performance.getEntriesByType('resource')
                    .some(r => r.name.includes('bg_loc_'+i+'.webp'))""", arg=i)
                check(f"loc{i}")
            page.evaluate("activeCatMood='sleep'; moodTimerEnd=Date.now()+5000; refreshUIAfterLangChange()")
            page.wait_for_selector("#cat-eyes-asleep")
            check("sleep")
            check_hud("sleep")
        # Spawn through the normal tick and restore the active order with its timer.
        page.evaluate("state.boosts.nextOrderCooldown = 0")
        page.wait_for_selector("#urgent-order-badge img")
        # Keep the order open when the test applies the sleep multiplier.
        page.evaluate("state.boosts.activeOrder.targetRate = 1e20; saveToLocal(state)")
        page.reload(wait_until="load")
        page.wait_for_function("window.sdkReady === 1")
        page.wait_for_selector(".side-widgets-stack #urgent-order-badge img")
        assert page.evaluate("""state.boosts.activeOrder.targetRate === 1e20 &&
            document.querySelector('#order-mini-fill').getBoundingClientRect().width > 0""")
        page.evaluate("""() => {
          Object.assign(state.run, {cookies:1e15, clickLevel:40});
          Object.assign(state.meta, {stars:123456, fish:2345678, yarn:100000});
          state.meta.wardrobe.equippedHead = "chef_hat_1";
          activeCatMood = "sleep";
          moodTimerEnd = Date.now() + 30000;
          refreshUIAfterLangChange();
        }""")
        page.wait_for_selector("#cat-eyes-asleep")
        page.wait_for_selector("#cat-mood-bubble")
        check("quest")
        check_hud("quest")
        # Bound each accessory at the simultaneous peaks of float and fever.
        hats = page.evaluate("""async () => {
          const wrapper = document.querySelector('#fever-wrapper');
          const head = document.querySelector('#cat-head-layer');
          const outfit = state.meta.wardrobe;
          const original = outfit.equippedHead;
          wrapper.classList.add('fever-active');
          const motions = wrapper.getAnimations({subtree:true})
            .filter(a => ['pkFloat', 'feverShake'].includes(a.animationName));
          if (motions.length !== 2) throw Error('Missing float or fever animation');
          const times = motions.map(a => a.currentTime);
          for (const a of motions) {
            a.pause();
            a.currentTime = a.effect.getTiming().duration / 2;
          }
          const gaps = {};
          for (const item of WARDROBE_CATALOG.head) {
            outfit.equippedHead = item.id;
            refreshUIAfterLangChange();
            await head.decode();
            gaps[item.id] = head.getBoundingClientRect().top -
              document.querySelector('#cat-mood-bubble').getBoundingClientRect().bottom;
          }
          outfit.equippedHead = original;
          refreshUIAfterLangChange();
          motions.forEach((a, i) => { a.currentTime = times[i]; a.play(); });
          wrapper.classList.remove('fever-active');
          return gaps;
        }""")
        assert min(hats.values()) >= 0, (name, hats)
        page.click("#urgent-order-badge")
        check("contract")
        assert page.evaluate("""() => {
          const images = [...document.querySelectorAll('#urgent-order-badge img, .order-heading img')];
          return images.length === 2 && images.every(img => img.naturalWidth === 192 &&
            img.getAttribute('src') === artUrl('ui', 'btn_quest')) &&
            document.querySelector('#urgent-order-badge').title === I18N.t('order.title');
        }""")
        page.click("#btn-close-order-modal")
        page.evaluate("""Object.assign(state.boosts, {
          orderRushTimer:15, sugarRushExpiresAt:Date.now()+15000, timelapseCooldownUntil:Date.now()+600000
        })""")
        page.wait_for_selector("#sugar-rush-pill")
        check("boosts")
        check_hud("boosts")
        if w < 768:
            height = page.locator(".panel-content-scroll").evaluate("el => el.clientHeight")
            assert height >= (210 if h >= 760 else 180), (name, "boosts", height)
        page.evaluate("state.boosts.activeOrder.targetRate = 0")
        page.wait_for_selector("#order-complete-modal img")
        check("completed")
        assert page.evaluate("""document.querySelector('.order-complete-card img')
            .getAttribute('src') === artUrl('ui', 'btn_quest')""")
        page.click("#btn-claim-order-reward")
        assert page.locator("#urgent-order-badge").count() == 0
        assert not errors, errors
        print(f"{name} PASS first rAF={frame['time']:.0f}ms before SDK; "
              f"{len(art)} WebP {sum((ROOT / x).stat().st_size for x in art)} B, "
              f"local {sum((ROOT / x).stat().st_size for x in initial)} B; "
              f"Nunito loaded, scrollClientH={scroll[0]}, full={scroll[2]}, toastShift=0, "
              f"wheel={fit['diameter']}px fitsH=true fitsV=true external/errors/overflow/overlaps=0", flush=True)
    finally:
        server.release.set()
        context.close()


def main():
    for source in [ROOT / "index.html", *ROOT.glob("css/*.css")]:
        styles = source.read_text(encoding="utf-8").lower()
        assert "cursive" not in styles and "fantasy" not in styles, source
    OUT.mkdir(exist_ok=True, parents=True)
    os.environ["TMP"] = os.environ["TEMP"] = str(OUT)
    with LocalServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        server.pending = threading.Event()
        server.release = threading.Event()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(args=["--disable-background-networking"])
        try:
            for w, h in ((360, 640), (390, 680), (390, 760), (375, 812), (390, 844), (1280, 720)):
                for lang in ("ru", "en", "tr"):
                    run(browser, server, w, h, lang)
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    main()
