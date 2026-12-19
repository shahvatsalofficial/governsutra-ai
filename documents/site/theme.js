// Runs in <head> before paint. Auto follows the device. Saved choice is auto, light, dark or mix.
(function () {
  var allowed = { auto: 1, light: 1, dark: 1, mix: 1 };
  var t = 'auto';
  try {
    var saved = localStorage.getItem('gs-theme');
    if (allowed[saved]) t = saved;
  } catch (e) { /* storage blocked: stay auto */ }
  var resolved = t;
  if (t === 'auto') {
    try { resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e2) { resolved = 'light'; }
  }
  document.documentElement.setAttribute('data-theme', resolved === 'auto' ? 'light' : resolved);
  document.documentElement.setAttribute('data-theme-choice', t);
})();
