/* KLB STORE: ежедневный кейс и «Новогодний праздник» (этап 1).
   Работает поверх KLB-REWARDS-1.sql. Если SQL не установлен, блоки просто не показываются. */
(function () {
  'use strict';
  const SB = window.KLBBackend, APP = window.KLBApp;
  if (!SB || !APP) return;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Number(n || 0).toLocaleString('ru-RU') + ' ₽';
  const pct = (n) => String(Number(n)).replace('.', ',') + '%';
  let data = null, timer = null, lastUser = undefined, busy = false;

  /* ---------- иллюстрации ---------- */
  const box = (c1, c2, cls = '') => `<svg class="rw-box ${cls}" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="g${c1.slice(1)}${c2.slice(1)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <rect class="rw-body" x="18" y="52" width="84" height="56" rx="8" fill="url(#g${c1.slice(1)}${c2.slice(1)})"/>
    <g class="rw-lid"><rect x="12" y="36" width="96" height="22" rx="7" fill="url(#g${c1.slice(1)}${c2.slice(1)})"/><rect x="12" y="36" width="96" height="22" rx="7" fill="#fff" opacity=".14"/>
    <path d="M60 36c-10-16-30-14-28-4 2 8 18 6 28 4zm0 0c10-16 30-14 28-4-2 8-18 6-28 4z" fill="#fff" opacity=".92"/></g>
    <rect x="53" y="36" width="14" height="72" fill="#fff" opacity=".9"/><rect x="18" y="74" width="84" height="12" fill="#fff" opacity=".18"/></svg>`;
  const PALETTES = [['#5b86ff', '#7b3dff'], ['#35d3ff', '#3d63ff'], ['#ff6bd5', '#7b3dff'], ['#3ddc84', '#1a9ad7'], ['#ffb347', '#ff5e7e']];
  const KIND_ICON = { discount: '％', bonus: '₽', manual: '★', nothing: '·' };

  const needLogin = () => { APP.notify('Войди в аккаунт, чтобы открывать кейсы'); APP.openLogin(); };
  const fmtLeft = (iso) => {
    const ms = Math.max(0, new Date(iso).getTime() - Date.now());
    const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':');
  };
  const dateRu = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  async function load() {
    const user = APP.getUser();
    if (!user) { data = null; return; }
    const r = await SB.rewardsOverview();
    data = r && r.daily && r.gift ? r : null;
  }

  /* ---------- блок на главной ---------- */
  function ensureStrip() {
    let strip = $('#rewardsStrip');
    if (strip) return strip;
    const anchor = $('#categories');
    if (!anchor) return null;
    strip = document.createElement('section');
    strip.id = 'rewardsStrip';
    strip.className = 'rw-strip';
    strip.innerHTML = `
      <button type="button" class="rw-card rw-daily" data-rw="daily"><span class="rw-card-ico">${box('#5b86ff', '#7b3dff')}</span>
        <span class="rw-copy"><b>Ежедневный кейс</b><small id="rwDailySub">Открой бесплатно — призы каждый день</small></span><span class="rw-chip" id="rwDailyChip">Открыть</span></button>
      <button type="button" class="rw-card rw-ny" data-rw="gifts"><span class="rw-card-ico">${box('#ff5e7e', '#ffb347')}</span>
        <span class="rw-copy"><b>Новогодний праздник KLB</b><small id="rwGiftSub">Подарок за каждую покупку от 300 ₽</small></span><span class="rw-chip" id="rwGiftChip">Смотреть</span></button>`;
    anchor.parentNode.insertBefore(strip, anchor);
    strip.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rw]');
      if (!b) return;
      b.dataset.rw === 'daily' ? openDaily() : openGifts();
    });
    return strip;
  }
  function ensureNav() {
    const nav = $('.main-nav');
    if (!nav || $('#rwNav')) return;
    const a = document.createElement('a');
    a.id = 'rwNav'; a.href = '#'; a.textContent = '🎁 Праздник';
    a.addEventListener('click', (e) => { e.preventDefault(); openGifts(); });
    nav.insertBefore(a, nav.querySelector('.telegram-channel-link') || null);
  }
  function paintStrip() {
    const strip = ensureStrip();
    if (!strip) return;
    const user = APP.getUser();
    const sub = $('#rwDailySub'), chip = $('#rwDailyChip'), gs = $('#rwGiftSub'), gc = $('#rwGiftChip');
    strip.classList.toggle('rw-hidden', !!user && !data);   // SQL ещё не установлен
    if (!user) { sub.textContent = 'Войди и открой бесплатно — призы каждый день'; chip.textContent = 'Войти'; gs.textContent = 'Подарок за каждую покупку от 300 ₽'; gc.textContent = 'Смотреть'; return; }
    if (!data) return;
    const d = data.daily, g = data.gift;
    if (d.can_open) { sub.textContent = d.streak > 0 ? `Серия ${d.streak} дн. · открой и продолжи серию` : 'Открой бесплатно — призы каждый день'; chip.textContent = 'Открыть'; chip.classList.add('hot'); }
    else if (d.reason === 'claimed') { sub.textContent = `Следующий кейс через ${fmtLeft(d.next_open_at)}`; chip.textContent = `Серия ${d.streak}`; chip.classList.remove('hot'); }
    else if (d.reason === 'need_purchase') { sub.textContent = 'Откроется после первой завершённой покупки'; chip.textContent = 'Условия'; chip.classList.remove('hot'); }
    else { sub.textContent = 'Скоро снова'; chip.textContent = 'Подробнее'; }
    if (!g.enabled) { gs.textContent = 'Акция скоро'; gc.textContent = 'Подробнее'; gc.classList.remove('hot'); }
    else if (g.available > 0) { gs.textContent = `Тебя ждут подарки: ${g.available}`; gc.textContent = `Открыть ${g.available}`; gc.classList.add('hot'); }
    else { gs.textContent = `Подарок за каждую покупку от ${money(g.min_purchase)}`; gc.textContent = 'Смотреть'; gc.classList.remove('hot'); }
  }

  /* ---------- общие куски модалок ---------- */
  const oddsList = (list) => `<ul class="rw-odds-list">${(list || []).map((o) => `<li><span class="rw-k rw-k-${esc(o.kind)}">${KIND_ICON[o.kind] || '·'}</span><span>${esc(o.title)}</span><b>${pct(o.chance)}</b></li>`).join('')}</ul>`;
  function resultCard(r) {
    const copy = r.promo_code ? `<div class="rw-code"><code>${esc(r.promo_code)}</code><button type="button" class="rw-copy-btn" data-copy="${esc(r.promo_code)}">Копировать</button></div>` : '';
    const note = {
      discount: r.promo_activated ? 'Скидка уже применится к твоей следующей покупке. Промокод действует 14 дней.' : 'Введи этот промокод при оплате. У тебя уже был активный промокод, поэтому новый мы не подставили сами.',
      bonus: 'Деньги уже на бонусном балансе. Им можно оплатить покупки, вывести нельзя.',
      manual: 'Этот приз выдаёт администрация вручную. Мы свяжемся с тобой, а статус виден в списке «Мои призы».',
      nothing: 'Не повезло, зато завтра будет новая попытка. Чем длиннее серия дней, тем выше шанс приза.'
    }[r.kind] || '';
    return `<div class="rw-result rw-kind-${esc(r.kind)}"><span class="rw-k rw-k-${esc(r.kind)} big">${KIND_ICON[r.kind] || '·'}</span><small>${r.kind === 'nothing' ? 'Результат' : 'Твой приз'}</small><h3>${esc(r.title)}</h3>${copy}<p>${note}</p></div>`;
  }
  function wireCopy(root) {
    root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Скопировано'; } catch (e) { b.textContent = b.dataset.copy; }
    }));
  }
  const historyHtml = (rows) => !rows || !rows.length ? '<p class="rw-muted">Пока призов нет. Первый уже рядом!</p>'
    : `<ul class="rw-history">${rows.map((r) => `<li><span class="rw-k rw-k-${esc(r.kind)}">${KIND_ICON[r.kind] || '·'}</span><div><b>${esc(r.title)}</b><small>${new Date(r.created_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ${r.source === 'daily' ? 'кейс' : 'подарок'}${r.status === 'pending' ? ' · ждёт выдачи' : r.status === 'delivered' ? ' · выдан' : ''}</small>${r.promo_code ? `<code>${esc(r.promo_code)}</code>` : ''}</div></li>`).join('')}</ul>`;

  /* ---------- ежедневный кейс ---------- */
  async function openDaily() {
    if (!APP.getUser()) return needLogin();
    await load(); paintStrip();
    if (!data) { APP.notify('Кейсы скоро появятся: нужно обновить базу'); return; }
    const d = data.daily;
    const dots = Array.from({ length: 7 }, (_, i) => {
      const n = i + 1, done = n <= (d.streak % 7 === 0 && d.streak > 0 ? 7 : d.streak % 7), next = !d.can_open ? false : n === ((d.streak % 7) + 1);
      return `<span class="rw-dot${done ? ' done' : ''}${next ? ' next' : ''}"><i>${n}</i></span>`;
    }).join('');
    const disabled = !d.can_open;
    const status = d.reason === 'claimed' ? `Следующий кейс через <b id="rwLeft">${fmtLeft(d.next_open_at)}</b>`
      : d.reason === 'need_purchase' ? 'Кейс откроется после твоей первой завершённой покупки на KLB STORE.'
      : d.reason === 'disabled' ? 'Акция сейчас на паузе.' : 'Открой бесплатно. Платить за открытие не нужно.';
    APP.modal('Ежедневный кейс', `<div class="rw-modal">
      <div class="rw-streak"><div class="rw-dots">${dots}</div><small>Серия: <b>${d.streak}</b> дн. Чем дольше серия, тем выше шанс приза.</small></div>
      <div class="rw-stage" id="rwStage">${d.today_grant ? resultCard(d.today_grant) : `<div class="rw-box-wrap">${box('#5b86ff', '#7b3dff', 'big')}<span class="rw-glow"></span></div>`}</div>
      <p class="rw-status" id="rwStatus">${status}</p>
      <button type="button" class="rw-open" id="rwOpen" ${disabled ? 'disabled' : ''}>${disabled ? 'Уже открыт' : 'Открыть кейс бесплатно'}</button>
      <details class="rw-details"><summary>Шансы и правила</summary><p class="rw-rules"><a href="help.html#promo" target="_blank" rel="noopener">Полные правила акций →</a></p>${oddsList(d.odds)}
        <p class="rw-rules">Кейс бесплатный, открывается 1 раз в сутки (граница дня по Москве). Шансы выше показаны для твоего следующего открытия. Денежные призы зачисляются на бонусный баланс: им можно оплатить покупки, вывести нельзя. Скидка выдаётся промокодом на одно использование на 14 дней. Подписки и товары выдаёт администрация вручную. Администрация вправе отказать в призе при накрутке и мультиаккаунтах.</p></details>
      <h4 class="rw-h">Мои призы</h4>${historyHtml(data.recent)}</div>`);
    wireCopy(document);
    clearInterval(timer);
    if (d.reason === 'claimed') timer = setInterval(() => { const el = $('#rwLeft'); if (!el) return clearInterval(timer); el.textContent = fmtLeft(d.next_open_at); }, 1000);
    const btn = $('#rwOpen');
    btn.addEventListener('click', async () => {
      if (busy || btn.disabled) return;
      busy = true; btn.disabled = true; btn.textContent = 'Открываем…';
      const stage = $('#rwStage'); stage.classList.add('shake');
      try {
        const [r] = await Promise.all([SB.openDailyCase(), new Promise((res) => setTimeout(res, 1300))]);
        stage.classList.remove('shake');
        stage.innerHTML = resultCard(r); stage.classList.add('pop'); wireCopy(stage);
        $('#rwStatus').innerHTML = 'Приз записан в «Мои призы». Возвращайся завтра за новым!';
        btn.textContent = 'Уже открыт';
        await load(); paintStrip();
      } catch (e) {
        stage.classList.remove('shake'); btn.disabled = false; btn.textContent = 'Открыть кейс бесплатно';
        APP.notify(SB.ruError ? SB.ruError(e) : 'Не получилось открыть кейс');
      } finally { busy = false; }
    });
  }

  /* ---------- Новогодний праздник ---------- */
  async function openGifts() {
    if (!APP.getUser()) { needLogin(); return; }
    await load(); paintStrip();
    if (!data) { APP.notify('Акция скоро появится: нужно обновить базу'); return; }
    const g = data.gift, seed = (APP.getUser().id || APP.getUser().username || 'k').length + (data.recent || []).length;
    const boxes = [0, 1, 2].map((i) => { const [a, b] = PALETTES[(seed + i * 2) % PALETTES.length]; return `<button type="button" class="rw-gbox" data-i="${i}" aria-label="Подарок ${i + 1}">${box(a, b)}<span class="rw-q">?</span></button>`; }).join('');
    const left = g.available > 0
      ? `Доступно подарков: <b>${g.available}</b>. Выбери любой из трёх.`
      : g.enabled ? `Подарков пока нет. Сделай покупку от <b>${money(g.min_purchase)}</b> и подтверди получение: появится новый подарок.` : 'Новогодняя акция сейчас не проходит.';
    APP.modal('🎁 Новогодний праздник KLB', `<div class="rw-modal rw-ny-modal">
      <div class="rw-hero"><h3>Подарок за каждую покупку</h3><p>Покупай от ${money(g.min_purchase)}, подтверждай получение и выбирай один из трёх подарков. Что внутри, узнаешь только после открытия.${g.ends_at ? ` Акция до ${dateRu(g.ends_at)}.` : ''}</p></div>
      <p class="rw-status" id="rwGStatus">${left}</p>
      <div class="rw-gifts" id="rwGifts">${boxes}</div>
      <div class="rw-stage" id="rwGStage" hidden></div>
      <details class="rw-details"><summary>Шансы и правила</summary><p class="rw-rules"><a href="help.html#promo" target="_blank" rel="noopener">Полные правила акций →</a></p>${oddsList(g.odds)}
        <p class="rw-rules">Подарок даётся за каждую завершённую покупку на сумму от ${money(g.min_purchase)}, не больше ${g.max_per_day} подарков в сутки. Цена товара из-за подарка не меняется, платить за подарок не нужно. Приз определяет система по указанным шансам, а не выбор коробки. Денежные призы зачисляются на бонусный баланс: им можно оплатить покупки, вывести нельзя. Скидка выдаётся промокодом на одно использование на 14 дней. Подписки и товары выдаёт администрация вручную. Администрация вправе отказать в призе при накрутке заказов и мультиаккаунтах.</p></details>
      <h4 class="rw-h">Мои призы</h4>${historyHtml(data.recent)}</div>`);
    const row = $('#rwGifts');
    if (!(g.enabled && g.available > 0)) row.classList.add('locked');
    row.addEventListener('click', async (e) => {
      const b = e.target.closest('.rw-gbox');
      if (!b || busy) return;
      if (!(g.enabled && data.gift.available > 0)) { b.classList.add('nudge'); setTimeout(() => b.classList.remove('nudge'), 500); APP.notify(g.enabled ? `Сделай покупку от ${money(g.min_purchase)}, чтобы открыть подарок` : 'Акция сейчас не проходит'); return; }
      busy = true; b.classList.add('shake'); row.classList.add('opening');
      try {
        const [r] = await Promise.all([SB.openGiftBox(), new Promise((res) => setTimeout(res, 1200))]);
        b.classList.remove('shake'); row.hidden = true;
        const st = $('#rwGStage'); st.hidden = false; st.innerHTML = resultCard(r) + (data.gift.available > 1 ? '<button type="button" class="rw-open" id="rwAgain">Открыть ещё подарок</button>' : ''); st.classList.add('pop'); wireCopy(st);
        await load(); paintStrip();
        const again = $('#rwAgain'); if (again) again.addEventListener('click', () => openGifts());
        $('#rwGStatus').innerHTML = data && data.gift.available > 0 ? `Осталось подарков: <b>${data.gift.available}</b>` : 'Все подарки открыты. Новый появится после следующей покупки от ' + money(g.min_purchase) + '.';
      } catch (err) {
        b.classList.remove('shake'); row.classList.remove('opening');
        APP.notify(SB.ruError ? SB.ruError(err) : 'Не получилось открыть подарок');
      } finally { busy = false; }
    });
  }

  /* ---------- запуск ---------- */
  async function tick() {
    const user = APP.getUser();
    const key = user ? user.id || user.username : null;
    if (key !== lastUser) { lastUser = key; data = null; }
    if (user && (!data || key !== lastUser)) await load();
    if (user && document.visibilityState === 'visible') { try { await load(); } catch (e) { /* ignore */ } }
    paintStrip();
  }
  function start() {
    ensureNav(); ensureStrip(); tick();
    setInterval(tick, 30000);
    setInterval(() => { // живой обратный отсчёт на главной
      if (data && data.daily && data.daily.reason === 'claimed') { const sub = $('#rwDailySub'); if (sub) sub.textContent = `Следующий кейс через ${fmtLeft(data.daily.next_open_at)}`; }
    }, 1000);
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('case') === '1') {
        history.replaceState(null, '', location.pathname);
        setTimeout(() => { if (APP.getUser()) openDaily(); else { APP.notify('Войди в аккаунт, чтобы открыть кейс'); if (APP.openLogin) APP.openLogin(); } }, 2500);
      }
    } catch (e) { /* ignore */ }
    window.addEventListener('klb-auth-changed', tick);
    document.addEventListener('click', (e) => { if (e.target.closest('#loginBtn,[data-profile],#authForm')) setTimeout(tick, 1500); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 400)); else setTimeout(start, 400);
})();
