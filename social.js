/* KLB STORE: бейджи продавцов, топ недели, лента покупок, счётчики (этап 2).
   Работает поверх KLB-REWARDS-2.sql. Если SQL не установлен, блоки просто не показываются. */
(function () {
  'use strict';
  const SB = window.KLBBackend;
  if (!SB || !SB.sellerBadges) return;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Number(n || 0).toLocaleString('ru-RU') + ' ₽';
  let badges = {}, top = [], feed = [], stats = null, feedIdx = 0, autoIds = new Set();

  const pluralRu = (n, f) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? f[2] : m > 1 && m < 5 ? f[1] : m === 1 ? f[0] : f[2]; };
  const ago = (iso) => {
    const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'только что';
    const m = Math.floor(s / 60); if (m < 60) return `${m} ${pluralRu(m, ['минуту', 'минуты', 'минут'])} назад`;
    const h = Math.floor(m / 60); if (h < 24) return `${h} ${pluralRu(h, ['час', 'часа', 'часов'])} назад`;
    const d = Math.floor(h / 24); return `${d} ${pluralRu(d, ['день', 'дня', 'дней'])} назад`;
  };
  const badgeHtml = (b) => {
    if (!b) return '';
    const o = [];
    if (b.verified) o.push('<span class="sb sb-ver" title="Проверен администрацией">✔ Проверенный</span>');
    if (b.fast) o.push('<span class="sb sb-fast" title="Быстро выдаёт товар">⚡ Быстрая выдача</span>');
    if (b.deals100) o.push('<span class="sb sb-100" title="100+ завершённых сделок">🏅 100 сделок</span>');
    if (b.top) o.push('<span class="sb sb-top" title="В топе продавцов недели">🔥 Топ недели</span>');
    return o.length ? `<div class="sb-row">${o.join('')}</div>` : '';
  };

  /* ---------- бейджи на карточках ---------- */
  function decorate() {
    document.querySelectorAll('.product-card[data-seller]').forEach((c) => {
      const id = c.dataset.seller;
      if (!id || c.dataset.sbDone === '1' && c.dataset.sbV === String(badges.__v || 0)) return;
      c.querySelectorAll('.sb-row').forEach((x) => x.remove());
      const html = badgeHtml(badges[id]);
      c.dataset.sbDone = '1'; c.dataset.sbV = String(badges.__v || 0);
      c.querySelectorAll('.sb-auto').forEach((x) => x.remove());
      const pid = c.querySelector('[data-product]') && c.querySelector('[data-product]').dataset.product;
      if (pid && autoIds.has(pid)) c.querySelector('.product-seller, h3')?.insertAdjacentHTML('afterend', '<div class="sb-row sb-auto"><span class="sb sb-fast">⚡ Автовыдача</span></div>');
      if (!html) return;
      const anchor = c.querySelector('.product-seller') || c.querySelector('h3');
      if (anchor) anchor.insertAdjacentHTML('afterend', html);
    });
  }

  /* ---------- блок на главной ---------- */
  function ensureBoard() {
    let el = $('#liveBoard');
    if (el) return el;
    const anchor = $('#categories');
    if (!anchor) return null;
    el = document.createElement('section');
    el.id = 'liveBoard'; el.className = 'lb';
    el.hidden = true;
    anchor.parentNode.insertBefore(el, anchor);
    return el;
  }
  function paintBoard() {
    const el = ensureBoard(); if (!el) return;
    if (!stats && !top.length && !feed.length) { el.hidden = true; return; }
    el.hidden = false;
    const cnt = stats ? `<div class="lb-stats">
      <span><i class="lb-dot"></i><b>${Number(stats.online || 0)}</b> на сайте</span>
      <span><b>${Number(stats.sellers_online || 0)}</b> ${pluralRu(Number(stats.sellers_online || 0), ['продавец', 'продавца', 'продавцов'])} в сети</span>
      <span><b>${Number(stats.deals_total || 0)}</b> ${pluralRu(Number(stats.deals_total || 0), ['сделка', 'сделки', 'сделок'])} завершено</span></div>` : '';
    const medals = ['🥇', '🥈', '🥉', '4', '5'];
    const topHtml = top.length ? `<div class="lb-top"><h3>🏆 Топ продавцов недели</h3><div class="lb-top-list">${top.map((s, i) => `
      <button type="button" class="lb-seller" data-seller-profile="${esc(s.seller_id)}"><span class="lb-medal">${medals[i] || i + 1}</span>
      <span class="lb-sname"><span class="lb-nm"><b>${esc(s.username)}</b>${s.verified ? '<i class="lb-ok" title="Проверенный продавец">✔</i>' : ''}</span><small>${Number(s.sales)} ${pluralRu(Number(s.sales), ['продажа', 'продажи', 'продаж'])}${Number(s.reviews) ? ` · ★ ${Number(s.rating).toFixed(1)} (${Number(s.reviews)})` : ''}</small></span></button>`).join('')}</div></div>` : '';
    const f = feed.length ? feed[feedIdx % feed.length] : null;
    const feedHtml = f ? `<div class="lb-feed" id="lbFeed"><span class="lb-feed-ico">🛒</span><span><b>${esc(f.buyer)}</b> купил «${esc(f.title)}» · ${money(f.amount)}<small> · ${ago(f.at)}</small></span></div>` : '';
    el.innerHTML = cnt + feedHtml + topHtml;
  }

  async function loadAll() {
    const [b, t, f, s, ai] = await Promise.all([SB.sellerBadges(), SB.topSellersWeek(), SB.recentPurchases(), SB.siteStats(), SB.autoListingIds ? SB.autoListingIds() : null]);
    if (Array.isArray(ai)) autoIds = new Set(ai);
    badges.__v = Date.now();
    if (Array.isArray(b)) { const m = {}; b.forEach((x) => { m[x.seller_id] = x; }); badges = m; }
    top = Array.isArray(t) ? t : []; feed = Array.isArray(f) ? f : []; stats = s && typeof s === 'object' ? s : null;
    paintBoard(); decorate();
  }

  function start() {
    ensureBoard();
    loadAll();
    setInterval(() => { if (document.visibilityState === 'visible') loadAll(); }, 60000);
    setInterval(() => { // листаем ленту покупок
      if (feed.length > 1) { feedIdx++; const f = feed[feedIdx % feed.length], box = $('#lbFeed'); if (box) { box.classList.remove('in'); void box.offsetWidth; box.innerHTML = `<span class="lb-feed-ico">🛒</span><span><b>${esc(f.buyer)}</b> купил «${esc(f.title)}» · ${money(f.amount)}<small> · ${ago(f.at)}</small></span>`; box.classList.add('in'); } }
    }, 4000);
    // карточки перерисовываются сайтом: добавляем бейджи заново
    const grid = document.body;
    let pending = false;
    new MutationObserver(() => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; decorate(); }); })
      .observe(grid, { childList: true, subtree: true });
    window.addEventListener('klb-auth-changed', loadAll);
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-seller-profile]');
      if (b && window.KLBApp && window.KLBApp.openProfile) window.KLBApp.openProfile(b.dataset.sellerProfile);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 500)); else setTimeout(start, 500);
})();
