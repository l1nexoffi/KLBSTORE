/* KLB STORE v3: боковое меню, колокольчик, значок чатов, быстрые фильтры. Логику магазина не меняет. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const app = () => window.KLBApp || {};
  const needLogin = (fn) => () => { const a = app(); if (a.getUser && a.getUser()) fn(a); else { const b = $('#loginBtn'); if (b) b.click(); } };
  const scrollTo = (sel) => { const t = $(sel); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const actions = {
    home: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    catalog: () => scrollTo('#catalog'),
    deals: needLogin((a) => a.showDeals && a.showDeals()),
    chats: needLogin((a) => a.openChats && a.openChats()),
    wallet: needLogin((a) => a.walletDialog && a.walletDialog()),
    profile: needLogin((a) => a.showProfile && a.showProfile()),
    support: () => { if (window.KLBSupport) window.KLBSupport.openModal(); else { const b = $('[data-open-support]'); if (b) b.click(); } },
    bonus: () => { const b = $('[data-rw="daily"]'); if (b) b.click(); else scrollTo('#categories'); }
  };
  document.addEventListener('click', (e) => {
    const n = e.target.closest('[data-nav]'); if (!n) return;
    const f = actions[n.dataset.nav]; if (!f) return;
    e.preventDefault(); f();
    document.querySelectorAll('.side-nav button').forEach((b) => b.classList.toggle('on', b === n));
  });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-scroll]'); if (b) { const t = $(b.dataset.scroll); if (t) t.scrollIntoView({ behavior: 'smooth' }); } });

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
