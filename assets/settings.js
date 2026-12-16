/* Runs in the <head> of every page, before it is drawn.
   Marks that JavaScript is available and applies any saved display settings. */
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  try {
    var saved = JSON.parse(window.localStorage.getItem('gbs-display') || '{}');
    if (saved.size && saved.size !== 100) root.setAttribute('data-text-size', String(saved.size));
    if (saved.contrast) root.classList.add('hc');
  } catch (e) {
    /* Storage can be blocked. The page still works at the default settings. */
  }
})();
