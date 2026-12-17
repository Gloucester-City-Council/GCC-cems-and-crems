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
  // keepFocus: closed by a click elsewhere, so focus stays where the person clicked.
  function closePanel(keepFocus) {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    if (keepFocus !== true) launcher.focus();
  }

  if (tools && launcher && panel) {
    launcher.addEventListener('click', function () {
      if (panel.hidden) openPanel(); else closePanel();
    });
    panel.querySelector('.a11y-close').addEventListener('click', function () { closePanel(); });
    // A click or tap anywhere outside the panel and its button closes the panel.
    document.addEventListener('pointerdown', function (e) {
      if (!panel.hidden && !tools.contains(e.target)) closePanel(true);
    });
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
  var scriptEl = document.currentScript || document.querySelector('script[src*="assets/site.js"]');

  /* Start fetching the search files as soon as someone clicks into a search box on any page,
     so they are already in the browser's cache when the results page opens. */
  var warmed = false;
  function warmSearch() {
    if (warmed || !scriptEl) return;
    warmed = true;
    import(new URL('../pagefind/pagefind.js', scriptEl.src).href).then(function (pf) { return pf.init(); }).catch(function () {});
  }
  Array.prototype.forEach.call(document.querySelectorAll('.search-form input'), function (box) {
    box.addEventListener('focus', warmSearch, { once: true });
  });

  if (resultsList) runSearch();

  /* The search page asks Pagefind, which reads an index built from the pages
     (see README, "Search"). The word list below adds the words people use that
     the pages do not: it points a word such as "died" at the page that answers it. */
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
    // Keep the page list out of the way while searching, so the page does not jump when results arrive.
    if (allPages) allPages.hidden = true;
    var loading = document.createElement('p');
    loading.className = 'search-message';
    loading.textContent = 'Searching\u2026';
    resultsList.parentNode.insertBefore(loading, resultsList);
    if (status) status.textContent = 'Searching';
    title.textContent = 'Searching for \u201c' + q + '\u201d';
    if (!words.length) { finish([]); return; }

    var links = Array.prototype.slice.call(document.querySelectorAll('#all-pages a[data-key]'));
    var byKey = {};
    links.forEach(function (a) { byKey[a.getAttribute('data-key')] = a; });
    var showGallery = words.some(function (w) { return /^(gallery|photo|photos|picture|pictures)$/.test(w); });

    function pathOf(href) { return new URL(href, window.location.href).pathname; }

    import(new URL('../pagefind/pagefind.js', scriptEl.src).href).then(function (pf) {
      // Each result needs one small request for its title and excerpt, so ask for no more than needed.
      function run(term, limit) {
        return pf.search(term).then(function (res) {
          return Promise.all(res.results.slice(0, limit || 10).map(function (r) { return r.data(); }));
        });
      }

      // All the words together first. If nothing has every word, fall back to any word.
      var main = run(words.join(' ')).then(function (rows) {
        if (rows.length || words.length < 2) return rows;
        return Promise.all(words.map(function (w) { return run(w, 6); })).then(function (lists) {
          var seen = {}, tally = [];
          lists.forEach(function (rows) {
            rows.forEach(function (d) {
              if (!seen[d.url]) { seen[d.url] = { d: d, n: 0 }; tally.push(seen[d.url]); }
              seen[d.url].n++;
            });
          });
          return tally.sort(function (a, b) { return b.n - a.n; }).map(function (t) { return t.d; });
        });
      });

      // Pages that the word list points to.
      var keys = [];
      words.forEach(function (w) {
        (SYN[w] || []).forEach(function (k) { if (byKey[k] && keys.indexOf(k) < 0) keys.push(k); });
      });
      var pointed = Promise.all(keys.map(function (k) {
        var a = byKey[k];
        return run(a.textContent.trim(), 3).then(function (rows) {
          var hit = rows.filter(function (d) { return pathOf(d.url) === pathOf(a.href); })[0];
          return hit || { url: a.getAttribute('href'), meta: { title: a.textContent.trim() }, excerpt: '' };
        });
      }));

      return Promise.all([pointed, main]).then(function (both) {
        var seen = {}, found = [], fromQuery = {};
        both[1].forEach(function (d) { fromQuery[pathOf(d.url)] = d; });
        both[0].concat(both[1]).forEach(function (d) {
          var p = pathOf(d.url);
          if (seen[p]) return;
          // A page found through the word list was looked up by its title, so its
          // highlights would be title words. Use the excerpt for what was typed, or none.
          if (fromQuery[p]) d = fromQuery[p];
          else d = { url: d.url, meta: d.meta, excerpt: (d.excerpt || '').replace(/<\/?mark>/g, '') };
          if (!showGallery && /\/gallery\//.test(p)) return;
          seen[p] = true;
          found.push({
            href: d.url.charAt(0) === '/' ? d.url : new URL(d.url, window.location.href).pathname,
            title: (d.meta && d.meta.title) || d.url,
            excerpt: d.excerpt || ''
          });
        });
        finish(found.slice(0, 10));
      });
    }).catch(function () {
      loading.remove();
      if (status) status.textContent = 'Search is not available';
      title.textContent = 'Search is not available just now';
      var p = document.createElement('p');
      p.className = 'search-message';
      p.innerHTML = 'Use the list of all pages below, or call us on <a class="tel" href="tel:01452396902">01452 396 902</a>.';
      resultsList.parentNode.insertBefore(p, resultsList);
      if (allPages) allPages.hidden = false;
    });

    // Pagefind's excerpt often opens with the page title, which the result already shows,
    // or starts part way through a sentence. Remove the repeated title and mark the cut.
    function tidy(html, heading) {
      var esc = function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
      var pattern = heading.split('').map(esc).join('(?:</?mark>)*');
      var out = html.replace(new RegExp('^\\s*(?:<mark>)*' + pattern + '(?:</mark>)*[.:]?\\s*', 'i'), '');
      if (/^(?:<mark>)?[a-z]/.test(out)) out = '\u2026 ' + out;
      if (out && !/[.!?]\s*$/.test(out.replace(/<\/?mark>/g, ''))) out += ' \u2026';
      return out;
    }

    // Build the excerpt from text nodes, keeping only <mark>, so nothing in the index can add markup.
    function setExcerpt(el, html) {
      html.split(/(<\/?mark>)/).forEach(function (part) {
        if (part === '<mark>') { el.appendChild(document.createElement('mark')); return; }
        if (part === '</mark>') { return; }
        var text = part.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
        var last = el.lastChild;
        (last && last.nodeName === 'MARK' && !last.textContent ? last : el).appendChild(document.createTextNode(text));
      });
    }

    function finish(found) {
      loading.remove();
      title.textContent = found.length + ' result' + (found.length === 1 ? '' : 's') + ' for \u201c' + q + '\u201d';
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
        setExcerpt(m, tidy(r.excerpt, r.title));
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
  /* ---------- Maps: load Google Maps only when asked ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.map-slot'), function (slot) {
    var note = document.createElement('p');
    note.textContent = 'This map is provided by Google. It loads only if you choose to show it, and Google may set cookies when it does.';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'button';
    btn.textContent = 'Show map of ' + slot.getAttribute('data-place');
    btn.addEventListener('click', function () {
      var frame = document.createElement('iframe');
      frame.src = slot.getAttribute('data-src');
      frame.title = slot.getAttribute('data-title');
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      slot.textContent = '';
      slot.classList.add('map-loaded');
      slot.appendChild(frame);
      frame.focus();
    });
    slot.appendChild(note);
    slot.appendChild(btn);
  });
})();
