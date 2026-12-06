/* global window, document */
// Sets the colour theme before the first paint (no light flash in dark mode).
// Kept in sync with packages/ui/src/lib/theme.ts (key `jb-theme`). A file, not an inline script,
// because the production CSP allows only same-origin scripts.
(function () {
  var t = null;
  try {
    t = localStorage.getItem('jb-theme');
  } catch {
    // storage blocked: fall back to the system setting
  }
  if (t !== 'light' && t !== 'dark') {
    t =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  }
  if (t === 'dark') document.documentElement.classList.add('dark');
})();
