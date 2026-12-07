/* KLB STORE: рефералка, розыгрыши, уведомления, просмотры и статистика продавца (этап 3).
   Работает поверх KLB-REWARDS-3.sql. Без SQL блоки просто не показываются. */
(function () {
  'use strict';
  const SB = window.KLBBackend, APP = window.KLBApp;
  if (!SB || !APP) return;
  const call = (n, ...a) => (typeof SB[n] === 'function' ? SB[n](...a) : Promise.resolve(null));
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Number(n || 0).toLocaleString('ru-RU') + ' ₽';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  let notices = [], giveaways = [], lastUser, busy = false;

  /* ---------- приглашение по ссылке ?ref=КОД ---------- */
  try {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref && /^[A-Za-z0-9]{4,16}$/.test(ref)) store.set('klb_ref', ref.toUpperCase());
  } catch (e) { /* ignore */ }
  async function applyPendingRef() {
    const code = store.get('klb_ref');
    if (!code || !APP.getUser()) return;
    const r = await call('applyReferral', code);
    store.del('klb_ref');
    if (r && r.ok) APP.notify('Приглашение принято! После первой покупки от 300 ₽ вы с другом получите бонус.');
  }

  try { // ссылка из Telegram: ?notices=1
    if (new URLSearchParams(location.search).get('notices') === '1') {
      history.replaceState(null, '', location.pathname);
      setTimeout(() => { if (APP.getUser()) openNotices(); }, 2800);
    }
  } catch (e) { /* ignore */ }

  /* ---------- блок кнопок на главной ---------- */
  function ensureStrip() {
    let el = $('#perksStrip');
    if (el) return el;
    const anchor = $('#liveBoard') || $('#categories');
    if (!anchor) return null;
    el = document.createElement('section');
    el.id = 'perksStrip'; el.className = 'pk3';
    el.innerHTML = `
      <button type="button" data-p3="ref"><span class="pk3-i">👥</span><span><b>Пригласи друга</b><small>Бонус вам обоим</small></span></button>
      <button type="button" data-p3="gw"><span class="pk3-i">🎉</span><span><b>Розыгрыши</b><small id="p3GwSub">Участие бесплатное</small></span></button>
      <button type="button" data-p3="bell"><span class="pk3-i">🔔</span><span><b>Уведомления</b><small id="p3BellSub">Скидки и новости</small></span><i class="pk3-n" id="p3BellN" hidden></i></button>`;
    anchor.parentNode.insertBefore(el, anchor.id === 'liveBoard' ? anchor.nextSibling : anchor);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p3]'); if (!b) return;
      if (b.dataset.p3 === 'gw') return openGiveaways();
      if (!APP.getUser()) { APP.notify('Войди в аккаунт'); return APP.openLogin(); }
      b.dataset.p3 === 'ref' ? openReferral() : openNotices();
    });
    return el;
  }
  function paintStrip() {
    const open = giveaways.filter((g) => g.status === 'open').length;
    const s1 = $('#p3GwSub'); if (s1) s1.textContent = open ? `Сейчас идёт: ${open}` : 'Участие бесплатное';
    const unread = notices.filter((n) => !n.is_read).length;
    const n = $('#p3BellN'); if (n) { n.hidden = !unread; n.textContent = unread > 9 ? '9+' : unread; }
    const s2 = $('#p3BellSub'); if (s2) s2.textContent = unread ? `Новых: ${unread}` : 'Скидки и новости';
  }

  /* ---------- реферальная программа ---------- */
  async function openReferral() {
    const r = await call('myReferral');
    if (!r) return APP.notify('Реферальная программа пока недоступна');
    const link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}ref.html?ref=${r.code}`;
    APP.modal('Пригласи друга', `<div class="p3-ref">
      <p class="modal-lead">Друг регистрируется по твоей ссылке и делает первую покупку от ${money(r.min_purchase)}. После подтверждения сделки бонусы получаете оба: <b>ты ${money(r.bonus_referrer)}</b>, <b>друг ${money(r.bonus_friend)}</b> на бонусный баланс.</p>
      <div class="p3-code"><span>Твой код</span><b>${esc(r.code)}</b></div>
      <div class="p3-link"><input readonly value="${esc(link)}" id="p3Link"><button class="primary-action" id="p3Copy">Копировать ссылку</button></div>
      <div class="p3-nums"><div><b>${Number(r.invited)}</b><span>приглашено</span></div><div><b>${Number(r.rewarded)}</b><span>купили</span></div><div><b>${money(r.earned)}</b><span>заработано</span></div></div>
      ${r.my_referrer ? '<p class="modal-lead">Ты пришёл по приглашению друга.</p>' : `<form id="p3CodeForm" class="p3-codeform"><input name="code" placeholder="Есть код друга? Введи его" maxlength="16"><button class="secondary-action" type="submit">Применить</button></form><p class="form-error" id="p3CodeErr"></p>`}
      <small class="p3-note">Награда выдаётся один раз за друга, друг должен быть новым покупателем. Лимит наград на одного пригласившего ограничен правилами площадки.</small></div>`);
    $('#p3Copy').onclick = async () => { try { await navigator.clipboard.writeText(link); } catch (e) { $('#p3Link').select(); document.execCommand('copy'); } APP.notify('Ссылка скопирована'); };
    const f = $('#p3CodeForm');
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const res = await call('applyReferral', f.elements.code.value);
      if (res && res.ok) { APP.notify('Код принят!'); openReferral(); }
      else $('#p3CodeErr').textContent = res && res.reason === 'already' ? 'Ты уже использовал приглашение.' : (SB.ruError ? SB.ruError({ message: res && res.reason }) : 'Код не подходит');
    };
  }

  /* ---------- розыгрыши ---------- */
  const leftTxt = (iso) => {
    const ms = new Date(iso).getTime() - Date.now(); if (ms <= 0) return 'завершается';
    const h = Math.floor(ms / 3600e3), d = Math.floor(h / 24);
    return d ? `${d} д ${h % 24} ч` : `${h} ч ${Math.floor((ms % 3600e3) / 60e3)} мин`;
  };
  async function openGiveaways() {
    giveaways = (await call('giveaways')) || giveaways; paintStrip();
    const list = giveaways.length ? giveaways.map((g) => `<article class="p3-gw ${g.status}">
      <div class="p3-gwh"><b>${esc(g.title)}</b><span class="p3-gwp">🎁 ${esc(g.prize)}</span></div>
      ${g.description ? `<p>${esc(g.description)}</p>` : ''}
      <small>Участников: ${Number(g.entries)} · победителей: ${Number(g.winners_count)}${g.status === 'open' ? ` · осталось ${leftTxt(g.ends_at)}` : ''}</small>
      ${g.status === 'open' ? `<button class="primary-action" data-join="${esc(g.id)}" ${g.joined ? 'disabled' : ''}>${g.joined ? '✓ Ты участвуешь' : 'Участвовать бесплатно'}</button>`
        : `<div class="p3-win">${g.won ? '🏆 Ты победил! Мы свяжемся с тобой.' : `Победители: ${(g.winners || []).map(esc).join(', ') || '—'}`}</div>`}</article>`).join('')
      : '<p class="modal-lead">Сейчас розыгрышей нет. Загляни позже — мы анонсируем новые в Telegram-канале.</p>';
    APP.modal('Розыгрыши KLB STORE', `<div class="p3-gwlist">${list}</div>`);
    document.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', async () => {
      if (!APP.getUser()) { APP.notify('Войди в аккаунт, чтобы участвовать'); return APP.openLogin(); }
      b.disabled = true;
      try { await call('joinGiveaway', b.dataset.join); APP.notify('Ты участвуешь в розыгрыше!'); openGiveaways(); }
      catch (err) { APP.notify(SB.ruError ? SB.ruError(err) : 'Не получилось'); b.disabled = false; }
    }));
  }

  /* ---------- уведомления ---------- */
  async function loadNotices(first) {
    if (!APP.getUser()) { notices = []; paintStrip(); return; }
    const n = await call('myNotices'); if (!Array.isArray(n)) return;
    notices = n;
    const seen = new Set((store.get('klb_notice_seen') || '').split(',').filter(Boolean));
    const fresh = n.filter((x) => !x.is_read && !seen.has(x.id));
    if (fresh.length) {
      APP.notify(fresh.length === 1 ? fresh[0].title : `Новых уведомлений: ${fresh.length}`);
      store.set('klb_notice_seen', [...seen, ...fresh.map((x) => x.id)].slice(-60).join(','));
    }
    paintStrip();
  }
  async function openNotices() {
    await loadNotices();
    const ico = { price_drop: '📉', referral: '👥', giveaway: '🏆' };
    APP.modal('Уведомления', notices.length ? `<div class="p3-nlist">${notices.map((n) => `<article class="p3-n ${n.is_read ? '' : 'new'}"><span>${ico[n.kind] || '🔔'}</span><div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${new Date(n.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div></article>`).join('')}</div>` : '<p class="modal-lead">Пока ничего нет. Мы сообщим, если цена товара из избранного снизится.</p>');
    const pr = await call('tgPrefs');
    if (pr) {
      const box = document.createElement('label');
      box.className = 'p3-tgpref';
      box.innerHTML = pr.linked
        ? `<input type="checkbox" ${pr.reminders ? 'checked' : ''}><span>Напоминания в Telegram (серия кейса, снижение цен)</span>`
        : '<span>Привяжи Telegram в профиле — и мы напомним о кейсе и скидках.</span>';
      const host = document.querySelector('.modal-body, .modal-content, .modal') || document.body;
      const list = host.querySelector('.p3-nlist') || host.querySelector('.modal-lead');
      if (list) list.insertAdjacentElement('afterend', box); else host.appendChild(box);
      const cb = box.querySelector('input');
      if (cb) cb.onchange = async () => { try { await call('tgSetReminders', cb.checked); APP.notify(cb.checked ? 'Напоминания включены' : 'Напоминания выключены'); } catch (e) { cb.checked = !cb.checked; } };
    }
    if (notices.some((n) => !n.is_read)) { await call('markNoticesRead'); notices = notices.map((n) => ({ ...n, is_read: true })); paintStrip(); }
  }

  /* ---------- просмотры товаров (для статистики продавца) ---------- */
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const queue = new Set();
  const dayKey = () => 'klb_v_' + new Date().toISOString().slice(0, 10);
  function seenSet() { try { return new Set(JSON.parse(sessionStorage.getItem(dayKey()) || '[]')); } catch (e) { return new Set(); } }
  function saveSeen(s) { try { sessionStorage.setItem(dayKey(), JSON.stringify([...s].slice(-400))); } catch (e) { /* ignore */ } }
  let io = null;
  function watchCards() {
    if (!('IntersectionObserver' in window)) return;
    if (!io) io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const id = e.target.querySelector('[data-product]')?.dataset.product;
      io.unobserve(e.target);
      if (id && UUID.test(id)) queue.add(id);
    }), { threshold: 0.6 });
    document.querySelectorAll('.product-card:not([data-p3v])').forEach((c) => { c.dataset.p3v = '1'; io.observe(c); });
  }
  setInterval(() => {
    if (!queue.size) return;
    const seen = seenSet(), ids = [...queue].filter((i) => !seen.has(i)).slice(0, 40);
    queue.clear(); if (!ids.length) return;
    ids.forEach((i) => seen.add(i)); saveSeen(seen); call('trackViews', ids);
  }, 4000);

  /* ---------- статистика продавца ---------- */
  async function openStats(days) {
    try {
      const s = await call('sellerStats', days);
      APP.modal('Статистика продавца', `<div class="p3-stats">
        <div class="p3-tabs">${[7, 30, 90].map((d) => `<button type="button" class="${d === s.days ? 'on' : ''}" data-days="${d}">${d} дн</button>`).join('')}</div>
        <div class="p3-grid"><div><b>${Number(s.views).toLocaleString('ru-RU')}</b><span>просмотров</span></div><div><b>${Number(s.sales)}</b><span>продаж</span></div><div><b>${money(s.revenue)}</b><span>выручка (без комиссии)</span></div><div><b>${s.sales ? money(s.avg_check) : '—'}</b><span>средний чек</span></div></div>
        ${Number(s.views) ? `<p class="modal-lead">Конверсия просмотров в продажи: <b>${Number(s.conversion).toLocaleString('ru-RU')}%</b></p>` : ''}
        <h3 class="pk-h">По товарам</h3>
        ${s.listings && s.listings.length ? `<div class="p3-ltable">${s.listings.map((l) => `<div><span>${esc(l.title)}</span><b>${Number(l.views)} 👁</b><b>${Number(l.sales)} ✓</b></div>`).join('')}</div>` : '<p class="modal-lead">Активных товаров нет.</p>'}
        <small class="p3-note">Просмотр считается, когда карточка товара показана покупателю (не чаще раза в сутки на человека).</small></div>`);
      document.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => openStats(Number(b.dataset.days))));
    } catch (err) { APP.notify(SB.ruError ? SB.ruError(err) : 'Статистика недоступна'); }
  }
  function injectStatsButton() {
    const b = $('#profileSeller');
    if (!b || $('#profileSellerStats')) return;
    const x = document.createElement('button');
    x.className = 'secondary-action'; x.id = 'profileSellerStats'; x.type = 'button'; x.textContent = 'Статистика';
    x.onclick = () => openStats(30);
    b.insertAdjacentElement('afterend', x);
  }

  /* ---------- запуск ---------- */
  async function tick() {
    const u = APP.getUser(), key = u ? u.id || u.username : null;
    if (key !== lastUser) { lastUser = key; if (u) applyPendingRef(); }
    giveaways = (await call('giveaways')) || giveaways;
    await loadNotices();
    paintStrip();
  }
  function start() {
    ensureStrip(); tick();
    setInterval(() => { if (document.visibilityState === 'visible') tick(); }, 60000);
    new MutationObserver(() => { watchCards(); injectStatsButton(); ensureStrip(); }).observe(document.body, { childList: true, subtree: true });
    watchCards();
    window.addEventListener('klb-auth-changed', tick);
    document.addEventListener('click', (e) => { if (e.target.closest('#loginBtn,[data-profile],#authForm')) setTimeout(tick, 1500); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 700)); else setTimeout(start, 700);
})();
