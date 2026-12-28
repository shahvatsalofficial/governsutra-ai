(function () {
  const root = document.documentElement;
  const body = document.body;
  const order = ['auto', 'light', 'dark', 'mix'];
  function resolve(choice) {
    if (choice === 'auto') {
      try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
    }
    return choice;
  }
  function setTheme(choice) {
    const resolved = resolve(choice);
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-choice', choice);
    try { localStorage.setItem('gs-theme', choice); } catch { /* ignore */ }
    const b = document.getElementById('theme-btn');
    if (b) { b.setAttribute('aria-pressed', choice !== 'light'); b.setAttribute('aria-label', 'Theme ' + choice + '. Switch theme'); }
  }
  const tb = document.getElementById('theme-btn');
  if (tb) {
    setTheme(root.getAttribute('data-theme-choice') || 'auto');
    tb.addEventListener('click', function () {
      const cur = root.getAttribute('data-theme-choice') || 'auto';
      setTheme(order[(order.indexOf(cur) + 1) % order.length]);
    });
  }

  const mb = document.getElementById('menu-btn');
  function menu(open) { body.classList.toggle('nav-open', open); if (mb) { mb.setAttribute('aria-expanded', String(open)); mb.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); } }
  if (mb) mb.addEventListener('click', function () { menu(!body.classList.contains('nav-open')); });
  const scrim = document.querySelector('.scrim'); if (scrim) scrim.addEventListener('click', function () { menu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu(false); });
  document.querySelectorAll('.side a').forEach(function (a) { a.addEventListener('click', function () { menu(false); }); });
  window.matchMedia('(min-width:960px)').addEventListener('change', function (m) { if (m.matches) menu(false); });

  function copy(text, btn) {
    const done = function () { btn.classList.add('done'); const l = btn.querySelector('.lbl'); if (l) l.textContent = 'Copied'; setTimeout(function () { btn.classList.remove('done'); if (l) l.textContent = 'Copy'; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () {});
    else { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch { /* ignore */ } t.remove(); }
  }
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copy(b.getAttribute('data-copy'), b); }); });
  document.querySelectorAll('.codewrap').forEach(function (w) {
    const pre = w.querySelector('pre'); if (!pre) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'copy'; b.setAttribute('aria-label', 'Copy code');
    const s = document.createElement('span'); s.className = 'lbl'; s.textContent = 'Copy'; b.appendChild(s); b.addEventListener('click', function () { copy(pre.innerText.replace(/\n$/, ''), b); }); w.appendChild(b);
  });
  document.querySelectorAll('pre, .install code, .term pre, .tw').forEach(function (el) {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
  });

  const links = document.querySelectorAll('.toc-r a');
  if (links.length && 'IntersectionObserver' in window) {
    const map = {}; links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    const io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { links.forEach(function (l) { l.classList.remove('on'); }); const a = map[e.target.id]; if (a) a.classList.add('on'); } });
    }, { rootMargin: '-80px 0px -70% 0px' });
    Object.keys(map).forEach(function (id) { const h = document.getElementById(id); if (h) io.observe(h); });
  }
})();
