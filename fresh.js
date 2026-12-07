/* KLB STORE: лента «Новинки» на главной (товары за последние 14 дней). */
(function () {
  'use strict';
  const SB = window.KLBBackend;
  if (!SB || !SB.catalog) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function build() {
    const host = document.querySelector('#productGrid');
    if (!host) return;
    let items = [];
    try { items = await SB.catalog(); } catch (e) { return; }
    const lim = Date.now() - 14 * 864e5;
    items = (items || []).filter((p) => p.created_at && new Date(p.created_at).getTime() > lim && Number(p.stock || 0) > 0)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 10);
    let el = document.getElementById('freshFeed');
    if (!items.length) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('section'); el.id = 'freshFeed'; el.className = 'fr';
      const anchor = host.closest('section') || host;
      anchor.parentNode.insertBefore(el, anchor);
    }
    el.innerHTML = `<h3>🆕 Новинки</h3><div class="fr-row">${items.map((p) => `<button type="button" class="fr-card" data-fresh="${esc(p.title)}"><span class="fr-new">NEW</span><div class="fr-img" style="${p.image_url ? `background-image:url('${esc(p.image_url)}')` : ''}">${p.image_url ? '' : '✦'}</div><b>${esc(p.title)}</b><span>${Number(p.price || 0).toLocaleString('ru-RU')} ₽</span></button>`).join('')}</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fresh]'); if (!b) return;
    const s = document.querySelector('#searchInput'); if (!s) return;
    s.value = b.dataset.fresh; s.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#productGrid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  function start() { build(); setInterval(() => { if (document.visibilityState === 'visible') build(); }, 180000); window.addEventListener('klb-auth-changed', build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 900)); else setTimeout(start, 900);
})();
