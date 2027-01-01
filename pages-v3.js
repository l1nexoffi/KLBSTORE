/* KLB STORE v3 — страницы «Чаты», «Сделки», «Кошелёк», «Профиль» на компьютере.
   Вся логика (чат, отмена сделки, споры, отзывы, пополнение) остаётся в script.js.
   Здесь только вёрстка страниц: script.js отдаёт окна (modal) сюда вместо всплывающего окна.
   На телефоне (<1000px) ничего не меняется: остаются привычные окна. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mq = window.matchMedia('(min-width:1000px)');
  const App = () => window.KLBApp || {};
  const SB = () => (window.KLBBackend && window.KLBBackend.configured ? window.KLBBackend : null);
  const money = (n) => Number(n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const money2 = (n) => Number(n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let kind = null;
  let view = null;

  const enabled = () => mq.matches && !!SB() && !!(App().getUser && App().getUser());
  const on = () => document.body.classList.contains('pv-on');

  function ensure() {
    if (view && document.body.contains(view)) return view;
    view = document.createElement('section');
    view.id = 'pageView';
    const main = $('main');
    main.parentNode.insertBefore(view, main);
    return view;
  }
  function setNav(k) {
    $$('.side-nav button').forEach((b) => b.classList.toggle('on', b.dataset.nav === k));
  }
  function enter(k) {
    if (!enabled()) return false;
    ensure();
    if (kind !== k) view.innerHTML = '';
    kind = k;
    view.dataset.kind = k;
    document.body.classList.add('pv-on');
    setNav(k);
    window.scrollTo(0, 0);
    return true;
  }
  function enterChats() {
    if (!enabled()) return false;
    return enter(kind === 'deals' ? 'deals' : 'chats');
  }
  function leave() {
    if (!on()) return;
    document.body.classList.remove('pv-on');
    kind = null;
    if (view) view.innerHTML = '';
  }
  const split = () => on() && !!$('#pagePane');

  /* ---------- общее ---------- */
  const STATUS = {
    paid: ['Активна', 'st-live'], seller_completed: ['Ждёт подтверждения', 'st-wait'], completed: ['Выполнено', 'st-done'],
    refunded: ['Отменена', 'st-off'], disputed: ['Спор', 'st-bad']
  };
  const statusOf = (st, dispute) => (dispute === '1' ? ['Спор', 'st-bad'] : STATUS[st] || ['—', 'st-off']);
  function ago(iso) {
    if (!iso) return '';
    const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    if (m < 1) return 'только что';
    if (m < 60) return m + ' мин. назад';
    if (m < 1440) return Math.round(m / 60) + ' ч. назад';
    return Math.round(m / 1440) + ' д. назад';
  }

  /* ---------- чаты и сделки ---------- */
  function renderSplit(body) {
    const deals = kind === 'deals';
    view.innerHTML = deals
      ? `<header class="pv-banner"><div class="pv-b-ico">🤝</div><div><h1>Сделки</h1><p>Ваши покупки, продажи и активные сделки</p></div><div class="pv-b-note"><b>Безопасные сделки</b><span>Оплата удерживается до подтверждения</span></div></header>`
      : `<header class="pv-title"><h1>Чаты</h1><p>Переписка по заказам и с поддержкой</p></header>`;
    view.insertAdjacentHTML('beforeend',
      `<div class="pv-tabs" id="pvTabs"></div><div class="pv-split"><aside class="pv-list" id="pvList">${body}</aside><section class="pv-pane" id="pagePane"><div class="pv-empty"><span>💬</span><b>${deals ? 'Выбери сделку' : 'Выбери чат'}</b><small>Сообщения и действия по заказу появятся здесь</small></div></section></div>`);
  }
  function tabsFor(chats, supportCount) {
    const all = chats.length, buy = chats.filter((c) => c.buyer_id === (App().getUser() || {}).id).length;
    const sell = all - buy, dis = chats.filter((c) => c.dispute).length;
    const t = kind === 'deals'
      ? [['all', 'Все сделки', all], ['buy', 'Покупки', buy], ['sell', 'Продажи', sell], ['dispute', 'Споры', dis]]
      : [['all', 'Все', all + supportCount], ['buy', 'Покупки', buy], ['sell', 'Продажи', sell], ['support', 'Поддержка', supportCount]];
    return t;
  }
  function applyFilter(host, f) {
    $$('#pvList .pk-chat, #pvList [data-support-chat], #pvList .chat-list-item', host).forEach((el) => {
      const role = el.dataset.role || 'support';
      const show = f === 'all' ? (kind === 'deals' ? !!el.dataset.role : true)
        : f === 'dispute' ? el.dataset.dispute === '1'
        : role === f;
      el.hidden = !show;
    });
  }
  function listReady(host, chats) {
    if (!on() || !$('#pvTabs')) return;
    // строки поддержки (без data-role) считаем отдельно
    const items = $$('.chat-list-item', host);
    const support = items.filter((el) => !el.dataset.role);
    items.forEach((el) => {
      if (el.dataset.role && !el.querySelector('.pk-deal')) {
        const [label, cls] = statusOf(el.dataset.status, el.dataset.dispute);
        el.insertAdjacentHTML('beforeend',
          `<span class="pk-deal"><b>${esc(el.dataset.title)}</b><small>${el.dataset.role === 'buy' ? 'Покупка' : 'Продажа'} · #${esc(el.dataset.oid)}</small></span><span class="pk-deal-r"><time>${esc(ago(el.dataset.created))}</time><em class="st ${cls}">${label}</em><strong>${money(el.dataset.price)} ₽</strong></span>`);
      }
    });
    const tabs = tabsFor(chats, support.length);
    const box = $('#pvTabs');
    let cur = 'all';
    const paint = () => {
      box.innerHTML = tabs.map(([k, n, c]) => `<button type="button" data-f="${k}" class="${k === cur ? 'on' : ''}${k === 'dispute' ? ' warn' : ''}">${n}<i>${c}</i></button>`).join('');
      applyFilter(host, cur);
    };
    box.onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; cur = b.dataset.f; paint(); };
    paint();
    // непрочитанные
    const sb = SB();
    if (sb && sb.unreadChats) sb.unreadChats().then((rows) => {
      (rows || []).forEach((r) => {
        const el = host.querySelector(`[data-open-chat="${r.chat_id}"]`);
        if (el && Number(r.unread) > 0 && !el.querySelector('.pv-unread')) el.insertAdjacentHTML('beforeend', `<i class="pv-unread">${Number(r.unread)}</i>`);
      });
    }).catch(() => {});
    // подсветка выбранного
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-open-chat]'); if (!b) return;
      $$('[data-open-chat]', host).forEach((x) => x.classList.toggle('on', x === b));
      const u = b.querySelector('.pv-unread'); if (u) u.remove();
    });
  }
  const STEPS = [['Заказ создан'], ['Ожидание продавца'], ['Готово'], ['Сделка завершена']];
  function timeline(st, created) {
    const idx = st === 'paid' ? 1 : st === 'seller_completed' ? 2 : st === 'completed' ? 4 : st === 'refunded' ? -1 : 1;
    const d = created ? new Date(created).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="dl-steps${st === 'refunded' ? ' off' : ''}">${STEPS.map((s, i) => {
      const cls = idx === -1 ? (i === 0 ? 'done' : '') : i < idx ? 'done' : i === idx ? 'now' : '';
      return `<div class="dl-step ${cls}"><i>${cls === 'done' ? '✓' : i + 1}</i><b>${s[0]}</b>${i === 0 ? `<small>${esc(d)}</small>` : ''}</div>`;
    }).join('')}</div>`;
  }
  function afterPane(pane) {
    const form = $('#chatSendForm', pane);
    const id = form && form.dataset.chat;
    const item = id && $(`#pvList [data-open-chat="${id}"]`);
    if (item) $$('#pvList [data-open-chat]').forEach((x) => x.classList.toggle('on', x === item));
    if (kind === 'deals' && item) {
      const shell = $('.funpay-chat-shell', pane);
      const [label, cls] = statusOf(item.dataset.status, item.dataset.dispute);
      if (shell) shell.insertAdjacentHTML('afterbegin',
        `<div class="dl-head"><div class="dl-ico">🛒</div><div class="dl-t"><span>${item.dataset.role === 'buy' ? 'Покупка' : 'Продажа'} · #${esc(item.dataset.oid)}</span><h3>${esc(item.dataset.title)}</h3><b>${money(item.dataset.price)} ₽</b></div><span class="st ${cls}">${label} · ${esc(ago(item.dataset.created))}</span></div>${timeline(item.dataset.status, item.dataset.created)}`);
    }
    // верх (шапка, кнопки действий) прокручивается отдельно, чтобы переписка и поле ввода всегда были видны
    const shell2 = $('.funpay-chat-shell', pane), tb = shell2 && $('.chat-toolbar', shell2);
    if (shell2 && tb && !$('.pv-top', shell2)) {
      const top = document.createElement('div'); top.className = 'pv-top';
      while (shell2.firstChild && shell2.firstChild !== tb) top.appendChild(shell2.firstChild);
      shell2.insertBefore(top, tb);
    }
    const box = $('#chatMessages', pane);
    if (box) box.scrollTop = box.scrollHeight;
  }

  /* ---------- кошелёк ---------- */
  const OPS = {
    deposit: 'Пополнение баланса', withdrawal_reserve: 'Вывод: резерв', withdrawal_refund: 'Вывод: возврат', withdrawal_paid: 'Вывод: выплачено',
    purchase: 'Покупка', purchase_escrow: 'Оплата заказа', bonus_grant: 'Бонус начислен', bonus_purchase: 'Оплата бонусами',
    bonus_refund: 'Возврат бонусов', dispute_refund: 'Возврат по сделке', sale: 'Продажа', commission: 'Комиссия', adjustment: 'Корректировка'
  };
  function renderWallet() {
    const i = (App().walletInfo && App().walletInfo()) || { main: 0, bonus: 0, reserved: 0, escrow: 0 };
    view.innerHTML = `
      <header class="pv-title with-ico"><span class="pv-ico">👛</span><div><h1>Кошелёк</h1><p>Управляй своими средствами легко и безопасно</p></div></header>
      <div class="wl-grid">
        <section class="wl-hero">
          <div class="wl-art" aria-hidden="true"><i>₽</i><b>K</b></div>
          <div class="wl-main">
            <span>Основной баланс · можно вывести</span>
            <strong>${money2(i.main)} ₽</strong>
            <div class="wl-sub">
              ${i.bonus > 0 ? `<em>Бонусы (только на покупки): <b>${money(i.bonus)} ₽</b></em>` : ''}
              ${i.escrow > 0 ? `<em>Удерживается по сделкам: <b>${money(i.escrow)} ₽</b></em>` : ''}
              ${i.reserved > 0 ? `<em>В обработке (вывод): <b>${money(i.reserved)} ₽</b></em>` : ''}
            </div>
            <div class="wl-btns"><button type="button" class="pv-btn primary" data-wallet="deposit">＋ Пополнить</button><button type="button" class="pv-btn" data-wallet="withdraw">↗ Вывести</button></div>
          </div>
        </section>
        <section class="wl-card wl-quick"><h3>⚡ Быстрые действия</h3>
          <div class="wl-q">
            <button type="button" data-wallet="history"><i>🕘</i><span>История операций</span></button>
            <button type="button" data-wallet="chats"><i>💬</i><span>Чаты и сделки</span></button>
            <button type="button" data-act="bonus"><i>🎁</i><span>Бонусы и награды</span></button>
            <button type="button" data-act="support"><i>🎧</i><span>Поддержка</span></button>
          </div>
        </section>
        <section class="wl-card wl-topup"><h3>⚡ Пополнение баланса</h3><small>Выбери способ пополнения</small>
          <div class="wl-methods"><button type="button" class="on" data-wallet="deposit"><i>🏦</i><b>Банковский перевод</b><small>заявка с кодом · зачисление после проверки</small></button></div>
        </section>
        <section class="wl-card wl-ops"><div class="wl-ops-h"><h3>🕘 Последние операции</h3><a href="#" data-wallet="history">Все операции →</a></div><div id="wlOps" class="wl-ops-list"><small>Загружаем…</small></div></section>
        <section class="wl-card wl-out"><h3>↗ Вывод средств</h3><small>Получи свои деньги на удобный способ</small>
          <div class="wl-methods"><button type="button" data-wallet="withdraw"><i>💳</i><b>Вывести средства</b><small>заявка обрабатывается администратором</small></button></div>
        </section>
        <section class="wl-card wl-safe"><h3>🛡 Безопасность</h3><ul><li>Оплата по сделке удерживается до подтверждения получения</li><li>При отмене сделки деньги возвращаются полностью, комиссия не удерживается</li><li>Спорные заказы рассматривает администрация</li></ul></section>
      </div>`;
    const sb = SB();
    if (sb && sb.ledger) sb.ledger().then((rows) => {
      const box = $('#wlOps'); if (!box) return;
      const list = (rows || []).slice(0, 5);
      box.innerHTML = list.length ? list.map((x) => {
        const a = Number(x.amount);
        return `<div class="wl-op"><i class="${a >= 0 ? 'plus' : 'minus'}">${a >= 0 ? '+' : '−'}</i><div><b>${esc(OPS[x.operation] || x.operation)}</b><small>${new Date(x.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></div><strong class="${a >= 0 ? 'plus' : 'minus'}">${a > 0 ? '+' : ''}${money(a)} ₽</strong></div>`;
      }).join('') : '<small>Операций пока нет</small>';
    }).catch(() => { const box = $('#wlOps'); if (box) box.innerHTML = '<small>Не удалось загрузить операции</small>'; });
    view.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'bonus') { const d = $('[data-rw="daily"]'); if (d) { leave(); d.click(); } }
      if (b.dataset.act === 'support' && window.KLBSupport) window.KLBSupport.openModal();
    };
  }

  /* ---------- профиль ---------- */
  function renderProfile(title, body) {
    view.innerHTML = `<div class="pr-wrap">${body}</div>`;
    const root = $('.pk-profile', view);
    if (!root || !$('#profileUsernameForm', root)) { root && root.classList.add('pr-plain'); return; }
    const take = (sel) => $(sel, root);
    const hero = take('.pk-user'), pills = take('.pk-pills');
    const L = document.createElement('div'), R = document.createElement('div'), B = document.createElement('div');
    L.className = 'pr-col'; R.className = 'pr-col'; B.className = 'pr-bottom';
    const card = (title2, ...nodes) => {
      const c = document.createElement('section'); c.className = 'pr-card';
      if (title2) c.insertAdjacentHTML('afterbegin', `<h3>${title2}</h3>`);
      nodes.filter(Boolean).forEach((n) => c.appendChild(n));
      return c;
    };
    const uf = take('#profileUsernameForm'), bf = take('#profileBioForm'), det = take('.profile-details');
    const wal = take('.pk-wallet'), stats = take('.profile-stats'), promo = take('.profile-promo-card'), partner = take('.partner-profile-card');
    const hd = take('h3.pk-h'); if (hd) hd.remove();
    L.append(card('👤 Основная информация', uf, bf), card('⚙ Аккаунт', det));
    const walCard = document.createElement('section'); walCard.className = 'pr-card pr-wallet'; if (wal) walCard.appendChild(wal);
    R.append(walCard, card('📊 Статистика', stats), promo && card('', promo), partner && card('', partner));
    $$('h3.section-subtitle, .review-list, .modal-actions, .modal-lead', root).forEach((n) => { if (n.parentNode === root) B.appendChild(n); });
    const reviewHead = B.querySelector('h3.section-subtitle');
    const pack = document.createElement('div'); pack.className = 'pr-grid';
    pack.append(L, R);
    const keep = [hero, pills].filter(Boolean);
    root.innerHTML = '';
    keep.forEach((n) => root.appendChild(n));
    root.append(pack);
    if (B.children.length) { const rc = document.createElement('section'); rc.className = 'pr-card pr-rev'; while (B.firstChild) rc.appendChild(B.firstChild); root.appendChild(rc); }
    if (reviewHead) reviewHead.textContent = '⭐ Последние отзывы';
  }

  /* ---------- приём окон из script.js ---------- */
  function take(title, body) {
    if (!kind || !on() || !enabled()) return false;
    const t = String(title);
    ensure();
    if (kind === 'chats' || kind === 'deals') {
      if (t === 'Чаты') { renderSplit(body); return true; }
      if (t === 'Чат по заказу') {
        const pane = $('#pagePane');
        if (!pane) return false;
        pane.innerHTML = body;
        afterPane(pane);
        return true;
      }
      return false;
    }
    if (kind === 'wallet' && t === 'Кошелёк') { renderWallet(); return true; }
    if (kind === 'profile' && (t === 'Мой профиль' || /^Профиль /.test(t))) { renderProfile(t, body); return true; }
    return false;
  }

  // вышли из аккаунта или сузили окно: возвращаем обычный вид
  setInterval(() => { if (on() && !enabled()) leave(); }, 1500);
  mq.addEventListener && mq.addEventListener('change', () => { if (!mq.matches) leave(); });

  window.KLBPages = { enter, enterChats, leave, take, split, listReady, enabled, kind: () => kind };
})();
