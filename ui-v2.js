/* KLB STORE — интерфейс v2: поиск в шапке главной, быстрые категории и нижнее меню на телефоне.
   Ничего не меняет в логике магазина: только нажимает существующие кнопки и поля. */
(function () {
  const $ = (s) => document.querySelector(s);
  const toCatalog = () => { const c = $('#catalog'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const form = $('#heroSearch');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = ($('#heroSearchInput') || {}).value || '';
      const target = $('#searchInput');
      if (target) { target.value = value.trim(); target.dispatchEvent(new Event('input', { bubbles: true })); }
      toCatalog();
    });
  }
  document.querySelectorAll('[data-hero-cat]').forEach((btn) => btn.addEventListener('click', () => {
    const tile = document.querySelector('[data-root-category="' + btn.dataset.heroCat + '"]');
    if (tile) tile.click();
    toCatalog();
  }));

  document.querySelectorAll('[data-scroll]').forEach((b) => b.addEventListener('click', () => { const t = $(b.dataset.scroll); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));

  // Нижнее меню (видно только на телефонах, см. theme-v2.css).
  const icons = {
    home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    heart: '<path d="M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.7-8 10.6-8 10.6z"/>',
    chat: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/>',
    user: '<circle cx="12" cy="8" r="4.2"/><path d="M4 21c.6-4.2 3.8-6.2 8-6.2s7.4 2 8 6.2z"/>'
  };
  const tabs = [
    { key: 'home', label: 'Каталог', icon: icons.home, run: () => toCatalog() },
    { key: 'grid', label: 'Категории', icon: icons.grid, run: () => { const c = $('#categories'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
    { key: 'heart', label: 'Избранное', icon: icons.heart, run: () => { const b = $('#favoritesBtn'); if (b) b.click(); } },
    { key: 'chat', label: 'Чаты', icon: icons.chat, run: () => { const c = $('#chatsBtn'); const l = $('#loginBtn'); if (c && !c.hidden) c.click(); else if (l) l.click(); } },
    { key: 'user', label: 'Профиль', icon: icons.user, run: () => { const l = $('#loginBtn'); if (l) l.click(); } }
  ];
  const bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.setAttribute('aria-label', 'Основное меню');
  bar.innerHTML = tabs.map((t) => '<button type="button" data-tab="' + t.key + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + t.icon + '</svg><span>' + t.label + '</span></button>').join('');
  document.body.appendChild(bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const tab = tabs.find((t) => t.key === b.dataset.tab);
    if (tab) tab.run();
  });
  const cat = $('#categories'), catalog = $('#catalog');
  const mark = () => {
    const y = window.scrollY + window.innerHeight * 0.35;
    const key = catalog && y >= catalog.offsetTop ? 'home' : cat && y >= cat.offsetTop ? 'grid' : null;
    bar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === key));
  };
  window.addEventListener('scroll', mark, { passive: true });
  mark();
})();
