// Apply the saved theme before first paint to avoid a flash of the wrong theme.
(function () {
  try {
    var t = localStorage.getItem('calc.theme');
    document.documentElement.dataset.theme = t ? JSON.parse(t) : 'dark';
  } catch (e) { document.documentElement.dataset.theme = 'dark'; }
})();
