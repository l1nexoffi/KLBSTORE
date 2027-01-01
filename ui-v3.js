/* KLB STORE v3: боковое меню, колокольчик, значок чатов, быстрые фильтры. Логику магазина не меняет. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const app = () => window.KLBApp || {};
  const needLogin = (fn) => () => { const a = app(); if (a.getUser && a.getUser()) fn(a); else { const b = $('#loginBtn'); if (b) b.click(); } };
  const scrollTo = (sel) => { const t = $(sel); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const P = () => window.KLBPages || { enter() {}, enterChats() {}, leave() {} };
  const actions = {
    home: () => { P().leave(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
    catalog: () => { P().leave(); setTimeout(() => scrollTo('#catalog'), 30); },
    deals: needLogin((a) => { P().enter('deals'); a.showDeals && a.showDeals(); }),
    chats: needLogin((a) => { P().enter('chats'); a.openChats && a.openChats(); }),
    wallet: needLogin((a) => a.walletDialog && a.walletDialog()),
    profile: needLogin((a) => a.showProfile && a.showProfile()),
    support: () => { if (window.KLBSupport) window.KLBSupport.openModal(); else { const b = $('[data-open-support]'); if (b) b.click(); } },
    bonus: () => { P().leave(); const b = $('[data-rw="daily"]'); if (b) b.click(); else scrollTo('#categories'); }
  };
  document.addEventListener('click', (e) => {
    const n = e.target.closest('[data-nav]'); if (!n) return;
    const f = actions[n.dataset.nav]; if (!f) return;
    e.preventDefault(); f();
    if (!['deals', 'chats', 'wallet', 'profile', 'support'].includes(n.dataset.nav) || !(window.KLBPages && window.KLBPages.enabled())) document.querySelectorAll('.side-nav button').forEach((b) => b.classList.toggle('on', b === n));
  });
  // любые переходы «вниз по сайту» закрывают страницу и возвращают главную
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-scroll], .side-brand, .brand-mobile, #categories .category, .hero3-btn');
    if (b && window.KLBPages) window.KLBPages.leave();
    const s = e.target.closest('[data-scroll]'); if (s) { const t = $(s.dataset.scroll); if (t) setTimeout(() => t.scrollIntoView({ behavior: 'smooth' }), 30); }
  });
  ['#heroSearchInput', '#searchInput'].forEach((id) => { const el = $(id); if (el) el.addEventListener('focus', () => { if (window.KLBPages) window.KLBPages.leave(); }); });
  // шапка: «Чаты», сердечко и баланс открывают нужные страницы
  const chatsTop = $('#chatsBtn'); if (chatsTop) chatsTop.addEventListener('click', () => { if (window.KLBPages) window.KLBPages.enter('chats'); }, true);

  // колокольчик в шапке открывает уведомления из social3.js
  const bell = $('#bellBtn');
  if (bell) bell.addEventListener('click', () => { const b = $('[data-p3="bell"]'); if (b) b.click(); });

  // кнопки шапки показываются только вошедшим; синхронизируем с «Чаты»
  const chats = $('#chatsBtn');
  function sync() {
    const logged = !!(app().getUser && app().getUser());
    if (bell) bell.hidden = !logged || !$('[data-p3="bell"]');
    const badge = $('#sideChatBadge');
    if (badge && chats) { const n = chats.getAttribute('data-unread'); badge.hidden = !n; badge.textContent = n || ''; }
  }
  const fc = $('#favoriteCount');
  function favSync() { if (fc) fc.classList.toggle('zero', !(parseInt(fc.textContent, 10) > 0)); }
  if (fc) { favSync(); new MutationObserver(favSync).observe(fc, { childList: true, characterData: true, subtree: true }); }
  setInterval(sync, 1500); setTimeout(sync, 600);

  // автовыдача: помечаем карточки «Мгновенно» и даём фильтр
  async function loadAuto() {
    try {
      const B = window.KLBBackend; if (!B || !B.autoListingIds) return;
      const ids = await B.autoListingIds(); if (!Array.isArray(ids)) return;
      window.KLBAutoIds = new Set(ids.map(String));
      const s = $('#searchInput'); if (s) s.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) { /* необязательно */ }
  }
  setTimeout(loadAuto, 1200); setInterval(loadAuto, 120000);

  // на телефоне фильтры сворачиваются под кнопку
  const flt = $('#filters');
  if (flt && !$('#filtersToggle')) {
    const t = document.createElement('button');
    t.type = 'button'; t.id = 'filtersToggle'; t.className = 'filters-toggle';
    t.innerHTML = '<span>⚙ Фильтры</span><i>⌄</i>';
    flt.parentNode.insertBefore(t, flt);
    t.addEventListener('click', () => { t.classList.toggle('open'); flt.classList.toggle('open'); });
  }

  // подсветка раздела при прокрутке
  const obs = 'IntersectionObserver' in window ? new IntersectionObserver((en) => {
    en.forEach((x) => { if (x.isIntersecting && !document.querySelector('#appModal .modal, #appModal [class*="modal"]')) {
      const id = x.target.id === 'catalog' || x.target.id === 'categories' ? 'catalog' : 'home';
      document.querySelectorAll('.side-nav [data-nav="home"],.side-nav [data-nav="catalog"]').forEach((b) => b.classList.toggle('on', b.dataset.nav === id));
    } });
  }, { threshold: .35 }) : null;
  if (obs) ['#home', '#catalog'].forEach((s) => { const t = $(s); if (t) obs.observe(t); });
})();
