/* KLB STORE: доверие — гарантия, автовозврат, отзывы на карточке и в оплате.
   Работает поверх KLB-TRUST-1.sql; если SQL не установлен — блоки просто не показываются. */
(function () {
  'use strict';
  const SB = window.KLBBackend;
  if (!SB) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, f) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? f[2] : m > 1 && m < 5 ? f[1] : m === 1 ? f[0] : f[2]; };
  let flags = {}, info = null, deals = {}, loaded = false;

  const warrText = (d) => (Number(d) > 0 ? `Гарантия ${d} ${plural(Number(d), ['день', 'дня', 'дней'])}` : 'Без гарантии');

  async function load() {
    try {
      const f = SB.listingFlags ? await SB.listingFlags() : null;
      if (Array.isArray(f)) { const m = {}; f.forEach((x) => { m[x.id] = x; }); flags = m; }
      else if (SB.autoListingIds) { const a = await SB.autoListingIds(); if (Array.isArray(a)) { const m = {}; a.forEach((id) => { m[id] = { id, auto: true, warranty: null }; }); flags = m; } }
      info = SB.trustInfo ? await SB.trustInfo() : null;
      if (SB.sellerBadges) { const b = await SB.sellerBadges(); if (Array.isArray(b)) { const m = {}; b.forEach((x) => { m[x.seller_id] = Number(x.deals || 0); }); deals = m; } }
    } catch (e) { /* необязательно */ }
    loaded = true; decorate();
  }

  function decorate() {
    document.querySelectorAll('.product-card').forEach((c) => {
      const btn = c.querySelector('[data-product]'); const pid = btn && btn.dataset.product;
      const key = pid + '|' + (loaded ? 1 : 0) + '|' + (deals[c.dataset.seller] || 0);
      if (c.dataset.trKey === key) return;
      c.dataset.trKey = key;
      c.querySelectorAll('.tr-row,.sb-auto').forEach((x) => x.remove());
      const line = c.querySelector('.product-rating-line');
      if (line) {
        line.querySelectorAll('.tr-deals').forEach((x) => x.remove());
        const n = deals[c.dataset.seller];
        if (n) line.insertAdjacentHTML('beforeend', `<small class="tr-deals"> · ${n} ${plural(n, ['продажа', 'продажи', 'продаж'])}</small>`);
        line.style.cursor = 'pointer'; line.title = 'Открыть профиль и отзывы продавца';
      }
      const f = flags[pid]; if (!f) return;
      const chips = [];
      if (f.auto) chips.push('<span class="sb sb-fast">⚡ Автовыдача</span>');
      if (f.warranty != null && Number(f.warranty) > 0) chips.push(`<span class="sb sb-ver">🛡 ${esc(warrText(f.warranty))}</span>`);
      if (!chips.length) return;
      (c.querySelector('.product-seller') || c.querySelector('h3'))?.insertAdjacentHTML('afterend', `<div class="sb-row tr-row">${chips.join('')}</div>`);
    });
  }

  async function checkout(product) {
    const box = document.getElementById('ckTrust'); if (!box) return;
    const f = flags[product.id] || {};
    const chips = [];
    if (f.auto) chips.push('<span class="sb sb-fast">⚡ Мгновенная выдача ключа</span>');
    if (f.warranty != null) chips.push(`<span class="sb sb-ver">🛡 ${esc(warrText(f.warranty))}</span>`);
    if (info && Number(info.refund_hours) > 0 && !f.auto) chips.push(`<span class="sb sb-top">⏱ Вернём деньги, если не выдадут за ${Number(info.refund_hours)} ч</span>`);
    box.innerHTML = chips.length ? `<div class="sb-row tr-row">${chips.join('')}</div>` : '';
    if (!product.seller_id) return;
    try {
      const [d, rv] = await Promise.all([SB.profileDetails(product.seller_id), SB.listingReviews ? SB.listingReviews(product.id, 3) : []]);
      if (!document.getElementById('ckTrust')) return;
      const st = d.stats || {}, avg = Number(st.average_rating || 0), cnt = Number(st.reviews_count || 0), sales = Number(st.completed_sales || 0);
      let h = `<div class="tr-seller"><b>★ ${avg.toFixed(1)}</b> · ${cnt} ${plural(cnt, ['отзыв', 'отзыва', 'отзывов'])} · ${sales} ${plural(sales, ['продажа', 'продажи', 'продаж'])}</div>`;
      if (Array.isArray(rv) && rv.length) {
        h += '<div class="tr-reviews">' + rv.slice(0, 3).map((r) => `<div class="tr-rv"><b>${esc(r.name || 'К***')}</b> <span>${'★'.repeat(Number(r.rating))}${'☆'.repeat(5 - Number(r.rating))}</span>${r.comment ? `<p>${esc(r.comment)}</p>` : ''}${r.photo_url ? `<a href="${esc(r.photo_url)}" target="_blank" rel="noopener" class="rv-photo"><img src="${esc(r.photo_url)}" alt="" loading="lazy"></a>` : ''}${r.seller_reply ? `<div class="rv-reply"><b>Ответ продавца</b><p>${esc(r.seller_reply)}</p></div>` : ''}</div>`).join('') + '</div>';
      }
      box.insertAdjacentHTML('beforeend', h);
    } catch (e) { /* необязательно */ }
  }

  window.KLBTrust = {
    checkout,
    refundNote() { return info && Number(info.refund_hours) > 0 ? ` Если продавец не выдаст товар за ${Number(info.refund_hours)} ч — деньги вернутся автоматически.` : ''; },
    warrantyNote(order) {
      const f = flags[order && order.listing_id]; const d = f && f.warranty != null ? f.warranty : (info ? info.default_warranty_days : null);
      return d != null && Number(d) > 0 ? ` 🛡 Гарантия ${d} ${plural(Number(d), ['день', 'дня', 'дней'])} со дня подтверждения: если что-то не так — нажми «Проблема с товаром».` : '';
    }
  };

  function start() {
    load();
    setInterval(() => { if (document.visibilityState === 'visible') load(); }, 90000);
    let p = false;
    new MutationObserver(() => { if (p) return; p = true; requestAnimationFrame(() => { p = false; decorate(); }); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', (e) => {
      const l = e.target.closest('.product-rating-line'); if (!l) return;
      const c = l.closest('.product-card'); if (c && c.dataset.seller && window.KLBApp && KLBApp.openProfile) KLBApp.openProfile(c.dataset.seller);
    });
    // автовозврат: подстраховка, если на сервере нет расписания
    const tick = () => { if (window.KLBApp && KLBApp.getUser && KLBApp.getUser() && SB.refundOverdue) SB.refundOverdue(); };
    setTimeout(tick, 8000); setInterval(tick, 300000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 700)); else setTimeout(start, 700);
})();
