// Runs in <head> before paint. Auto follows the device. Saved choice is auto, light, dark or mix.
(function () {
  const allowed = { auto: 1, light: 1, dark: 1, mix: 1 };
  let t = 'auto';
  try {
    const saved = localStorage.getItem('gs-theme');
    if (allowed[saved]) t = saved;
  } catch { /* storage blocked: stay auto */ }
  let resolved = t;
  if (t === 'auto') {
    try { resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { resolved = 'light'; }
  }
  document.documentElement.setAttribute('data-theme', resolved === 'auto' ? 'light' : resolved);
  document.documentElement.setAttribute('data-theme-choice', t);
})();
