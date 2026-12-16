/* Gloucester Bereavement Services
   Everything here is an enhancement. Every page works without it. */
(function () {
  'use strict';

  var root = document.documentElement;

  /* ---------- Main menu ---------- */

  var nav = document.getElementById('site-nav');
  var menuButton = document.querySelector('.menu-button');
  var toggles = Array.prototype.slice.call(document.querySelectorAll('.nav-toggle'));

  function panelFor(toggle) {
    return document.getElementById(toggle.getAttribute('aria-controls'));
  }

  function closeAll(except) {
    toggles.forEach(function (t) {
      if (t === except) return;
      t.setAttribute('aria-expanded', 'false');
      var p = panelFor(t);
      if (p) p.hidden = true;
    });
  }

  toggles.forEach(function (toggle) {
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      closeAll(toggle);
      toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
      var p = panelFor(toggle);
      if (p) p.hidden = open;
    });
  });

  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest || !e.target.closest('.nav-item')) closeAll();
  });

  if (menuButton && nav) {
    menuButton.addEventListener('click', function () {
      var open = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', open ? 'false' : 'true');
      menuButton.querySelector('.menu-button-label').textContent = open ? 'Menu' : 'Close';
      nav.classList.toggle('is-open', !open);
      if (open) closeAll();
    });
  }

  /* ---------- Display settings: text size and high contrast ---------- */

  var SIZES = [100, 110, 120, 135, 150];
  var KEY = 'gbs-display';

  function readSettings() {
    try { return JSON.parse(window.localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveSettings(s) {
    try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* not saved; still applied to this page */ }
  }

  var settings = readSettings();
  settings.size = SIZES.indexOf(settings.size) > -1 ? settings.size : 100;
  settings.contrast = !!settings.contrast;

  var tools = document.querySelector('.a11y-tools');
  var launcher = tools && tools.querySelector('.a11y-launcher');
  var panel = tools && tools.querySelector('.a11y-panel');
  var sizeOut = tools && tools.querySelector('.a11y-size output');
  var contrastButton = tools && tools.querySelector('[data-setting="contrast"]');

  function apply() {
    if (settings.size === 100) root.removeAttribute('data-text-size');
    else root.setAttribute('data-text-size', String(settings.size));
    root.classList.toggle('hc', settings.contrast);
    if (sizeOut) sizeOut.textContent = settings.size + '%';
    if (contrastButton) contrastButton.setAttribute('aria-pressed', settings.contrast ? 'true' : 'false');
    saveSettings(settings);
  }

  function step(dir) {
    var i = SIZES.indexOf(settings.size) + dir;
    settings.size = SIZES[Math.max(0, Math.min(SIZES.length - 1, i))];
    apply();
  }

  function openPanel() {
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    var first = panel.querySelector('button');
    if (first) first.focus();
  }
  function closePanel() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }

  if (tools && launcher && panel) {
    launcher.addEventListener('click', function () {
      if (panel.hidden) openPanel(); else closePanel();
    });
    panel.querySelector('.a11y-close').addEventListener('click', closePanel);
    panel.querySelector('[data-step="-1"]').addEventListener('click', function () { step(-1); });
    panel.querySelector('[data-step="1"]').addEventListener('click', function () { step(1); });
    contrastButton.addEventListener('click', function () { settings.contrast = !settings.contrast; apply(); });
    panel.querySelector('.a11y-reset').addEventListener('click', function () {
      settings = { size: 100, contrast: false };
      apply();
    });
    apply();
  }

  /* ---------- Escape closes whatever is open ---------- */

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var openToggle = toggles.filter(function (t) { return t.getAttribute('aria-expanded') === 'true'; })[0];
    if (openToggle) { closeAll(); openToggle.focus(); return; }
    if (menuButton && menuButton.getAttribute('aria-expanded') === 'true') { menuButton.click(); menuButton.focus(); return; }
    if (panel && !panel.hidden) closePanel();
  });

  /* ---------- Back to top moves focus as well as scrolling ---------- */

  var back = document.querySelector('.back-to-top');
  if (back) {
    back.addEventListener('click', function (e) {
      e.preventDefault();
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      var first = document.querySelector('.skip-link');
      if (first) first.focus({ preventScroll: true });
    });
  }

  /* ---------- Photo viewer ---------- */

  var galleries = document.querySelectorAll('.gallery');
  if (galleries.length && typeof HTMLDialogElement === 'function') {
    var box = document.createElement('dialog');
    box.className = 'lightbox';
    box.innerHTML =
      '<button type="button" class="lightbox-close">Close <span aria-hidden="true">×</span></button>' +
      '<img alt="">' +
      '<p class="lightbox-caption"><span class="lightbox-text"></span> <span class="lightbox-count"></span></p>' +
      '<button type="button" class="lightbox-prev" aria-label="Previous photo">‹</button>' +
      '<button type="button" class="lightbox-next" aria-label="Next photo">›</button>';
    document.body.appendChild(box);
    var img = box.querySelector('img');
    var list = [];
    var index = 0;
    var returnTo = null;

    function show(i) {
      index = (i + list.length) % list.length;
      var item = list[index];
      img.src = item.getAttribute('href');
      img.alt = item.querySelector('img').getAttribute('alt');
      var caption = item.querySelector('.gallery-caption').textContent;
      box.querySelector('.lightbox-text').textContent = caption;
      box.querySelector('.lightbox-count').textContent = (index + 1) + ' of ' + list.length;
      box.setAttribute('aria-label', caption);
    }

    Array.prototype.forEach.call(galleries, function (g) {
      g.addEventListener('click', function (e) {
        var link = e.target.closest('.gallery-item');
        if (!link) return;
        e.preventDefault();
        list = Array.prototype.slice.call(g.querySelectorAll('.gallery-item'));
        returnTo = link;
        show(list.indexOf(link));
        box.showModal();
        box.querySelector('.lightbox-close').focus();
      });
    });

    box.querySelector('.lightbox-close').addEventListener('click', function () { box.close(); });
    box.querySelector('.lightbox-prev').addEventListener('click', function () { show(index - 1); });
    box.querySelector('.lightbox-next').addEventListener('click', function () { show(index + 1); });
    box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { show(index + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { show(index - 1); e.preventDefault(); }
    });
    box.addEventListener('close', function () { if (returnTo) returnTo.focus(); });
  }

  /* ---------- Search ---------- */

  var resultsList = document.getElementById('search-results');
  if (resultsList) runSearch();

  function runSearch() {
    var params = new URLSearchParams(window.location.search);
    var q = (params.get('q') || '').trim();
    var input = document.getElementById('results-search');
    var title = document.getElementById('search-title');
    var status = document.getElementById('search-status');
    var empty = document.getElementById('search-empty');
    var none = document.getElementById('search-none');
    var allPages = document.getElementById('all-pages');
    if (input) input.value = q;
    if (!q) return;

    var STOP = 'a an the and or of to for in on at is are i my me we our us has have had just do does what how many much can if who someone somebody about with be been get need want please'.split(' ');
    var SYN = { died: ['when-someone-dies'], dies: ['when-someone-dies'], death: ['when-someone-dies'], dead: ['when-someone-dies'], register: ['when-someone-dies'], fee: ['fees'], fees: ['fees'], cost: ['fees'], costs: ['fees'], price: ['fees'], prices: ['fees'], pay: ['fees'], charges: ['fees'], form: ['forms'], forms: ['forms'], ashes: ['collecting-ashes', 'scattering-ashes'], scatter: ['scattering-ashes'], scattering: ['scattering-ashes'], collect: ['collecting-ashes'], collecting: ['collecting-ashes'], grave: ['burials', 'caring-for-graves'], graves: ['burials', 'caring-for-graves'], war: ['war-graves'], cwgc: ['war-graves'], visit: ['visiting-us'], visiting: ['visiting-us'], records: ['family-history'], genealogy: ['family-history'], history: ['family-history'], woodland: ['natural-burial'], natural: ['natural-burial'], baby: ['when-a-baby-dies'], babies: ['when-a-baby-dies'], infant: ['when-a-baby-dies', 'infant-cremation'], stillborn: ['when-a-baby-dies'], child: ['when-a-baby-dies'], headstone: ['cemetery-rules', 'memorials'], memorial: ['memorials'], memorials: ['memorials'], plaque: ['memorial-plaques'], plaques: ['memorial-plaques'], bench: ['memorial-benches'], benches: ['memorial-benches'], rose: ['memorial-rose-trees'], sanctum: ['memorial-plaques'], oak: ['memorial-50-year'], renew: ['memorial-renewal'], renewal: ['memorial-renewal'], renewing: ['memorial-renewal'], expire: ['memorial-renewal'], expired: ['memorial-renewal'], remembrance: ['memorial-lifelong'], open: ['contact'], opening: ['contact'], parking: ['contact'], directions: ['contact'], dog: ['cemetery-rules'], dogs: ['cemetery-rules'], turf: ['caring-for-graves'], turfing: ['caring-for-graves'], funeral: ['arranging-a-funeral'], abroad: ['died-abroad'], repatriation: ['died-abroad'], overseas: ['died-abroad'], webcast: ['webcasts'], organ: ['fees-cremation', 'cremation'], wake: ['the-arbor'], cafe: ['the-arbor', 'support'], coffee: ['whats-on', 'support'], grief: ['support', 'support-organisations'], support: ['support', 'support-organisations'] };

    var words = q.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter(function (w) { return w && STOP.indexOf(w) < 0; });
    if (empty) empty.hidden = true;
    title.textContent = 'Searching for “' + q + '”';
    if (!words.length) { finish([]); return; }

    var links = Array.prototype.slice.call(document.querySelectorAll('#all-pages a[data-key]'));
    var showGallery = words.some(function (w) { return /^(gallery|photo|photos|picture|pictures)$/.test(w); });
    var pages = links.filter(function (a) { return showGallery || !/^gallery/.test(a.getAttribute('data-key')); });

    function hit(s, w) {
      return new RegExp('\\b' + w.replace(/'/g, "['’]?") + '(s|es)?\\b').test(s);
    }

    Promise.all(pages.map(function (a) {
      return fetch(a.href).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var main = doc.querySelector('main');
        var titleText = ((doc.querySelector('h1') || {}).textContent || a.textContent).trim();
        var lede = ((doc.querySelector('.lede') || {}).textContent || '').trim();
        var heads = Array.prototype.map.call(doc.querySelectorAll('main h2, main h3'), function (h) { return h.textContent; }).join(' ').toLowerCase();
        var body = main ? main.textContent.toLowerCase() : '';
        var key = a.getAttribute('data-key');
        var t = titleText.toLowerCase(), l = lede.toLowerCase();
        var score = 0, matched = 0;
        words.forEach(function (w) {
          var sc = 0;
          if ((SYN[w] || []).indexOf(key) > -1) sc += 20;
          if (hit(t, w)) sc += 12;
          if (hit(heads, w)) sc += 5;
          if (hit(l, w)) sc += 4;
          if (hit(body, w)) sc += 1;
          if (sc) matched++;
          score += sc;
        });
        if (t.indexOf(q.toLowerCase()) > -1) score += 15;
        return { href: a.getAttribute('href'), title: titleText, lede: lede, score: score, all: matched === words.length };
      });
    })).then(function (rows) {
      var found = rows.filter(function (r) { return r.score > 0; })
        .sort(function (x, y) { return (y.all - x.all) || (y.score - x.score); })
        .slice(0, 12);
      finish(found);
    });

    function finish(found) {
      title.textContent = found.length + ' result' + (found.length === 1 ? '' : 's') + ' for “' + q + '”';
      document.title = title.textContent + ' - Gloucester Bereavement Services';
      resultsList.innerHTML = '';
      found.forEach(function (r) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.className = 'result';
        a.href = r.href;
        var t = document.createElement('span');
        t.className = 'result-title';
        t.textContent = r.title;
        var m = document.createElement('span');
        m.className = 'result-meta';
        m.textContent = r.lede.length > 130 ? r.lede.slice(0, 130).replace(/\s+\S*$/, '') + '…' : r.lede;
        a.appendChild(t);
        a.appendChild(m);
        li.appendChild(a);
        resultsList.appendChild(li);
      });
      if (none) none.hidden = found.length > 0;
      if (allPages) allPages.hidden = found.length > 0;
      if (status) status.textContent = found.length + ' result' + (found.length === 1 ? '' : 's') + ' found';
    }
  }
})();
