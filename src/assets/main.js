// rameshm.com: theme toggle, mobile menu, copy-to-clipboard, skills filter, back to top.
(function () {
  'use strict';

  var root = document.documentElement;
  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  function initTheme() {
    var btn = $('#theme-toggle');
    if (!btn) return;
    var system = function () { return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; };
    var stored = function () { try { return localStorage.getItem('color-scheme'); } catch (e) { return null; } };
    var current = function () { return stored() || system(); };

    function apply(scheme) {
      root.setAttribute('data-theme', scheme);
      var meta = $('meta[name="color-scheme"]');
      if (meta) meta.content = scheme;
      btn.setAttribute('aria-label', 'Switch to ' + (scheme === 'dark' ? 'light' : 'dark') + ' theme');
    }

    apply(current());
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('color-scheme', next); } catch (e) {}
      apply(next);
    });
    window.addEventListener('storage', function (e) {
      if (e.key === 'color-scheme') apply(e.newValue || system());
    });
  }

  function initMenu() {
    var btn = $('#mobile-nav-toggle');
    var drawer = $('#mobile-drawer');
    if (!btn || !drawer) return;

    function set(open) {
      drawer.classList.toggle('open', open);
      drawer.inert = !open;
      btn.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    }

    btn.addEventListener('click', function () { set(!drawer.classList.contains('open')); });
    drawer.addEventListener('click', function (e) {
      if (e.target === drawer || e.target.closest('a')) set(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('open')) { set(false); btn.focus(); }
    });
    matchMedia('(min-width: 50rem)').addEventListener('change', function (e) { if (e.matches) set(false); });
  }

  function initCopy() {
    var toast = $('#toast-alert');
    var timer;
    function show(msg) {
      if (!toast) return;
      toast.querySelector('.toast-text').textContent = msg;
      toast.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(function () { toast.classList.remove('show'); }, 2400);
    }
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-copy]');
      if (!el) return;
      var text = el.getAttribute('data-copy');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { show('Copied ' + text); }, function () { prompt('Copy address:', text); });
      } else {
        prompt('Copy address:', text);
      }
    });
  }

  function initSkillsFilter() {
    var tabs = $$('[data-skill-filter]');
    var groups = $$('.skill-group');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-skill-filter');
        tabs.forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
        groups.forEach(function (g) {
          g.hidden = target !== 'all' && g.getAttribute('data-category') !== target;
        });
      });
    });
  }

  function initBackToTop() {
    var btn = $('#back-to-top');
    if (!btn) return;
    window.addEventListener('scroll', function () { btn.classList.toggle('show', scrollY > 600); }, { passive: true });
    btn.addEventListener('click', function () { scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  initTheme();
  initMenu();
  initCopy();
  initSkillsFilter();
  initBackToTop();
})();
