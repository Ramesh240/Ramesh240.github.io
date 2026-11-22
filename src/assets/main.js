// rameshm.com — Client Interaction Engine
// Theme switcher, mobile navigation drawer, click-to-flip cards, clipboard toast, skills filter, back-to-top

(function () {
  'use strict';

  /* ---------- Theme Switcher ---------- */
  function initTheme() {
    var themeToggle = document.getElementById('theme-toggle');
    if (!themeToggle) return;

    function getSystemScheme() {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function getCurrentScheme() {
      var stored = localStorage.getItem('color-scheme');
      return stored ? stored : getSystemScheme();
    }

    function applyScheme(scheme) {
      document.documentElement.setAttribute('data-theme', scheme);
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.content = scheme;
      themeToggle.setAttribute('aria-label', 'Switch to ' + (scheme === 'dark' ? 'light' : 'dark') + ' theme');
    }

    applyScheme(getCurrentScheme());

    themeToggle.addEventListener('click', function () {
      var next = getCurrentScheme() === 'dark' ? 'light' : 'dark';
      localStorage.setItem('color-scheme', next);
      applyScheme(next);
    });

    window.addEventListener('storage', function (e) {
      if (e.key === 'color-scheme') {
        applyScheme(e.newValue || getSystemScheme());
      }
    });
  }

  /* ---------- Mobile Drawer Navigation ---------- */
  function initMobileDrawer() {
    var toggleBtn = document.getElementById('mobile-nav-toggle');
    var drawer = document.getElementById('mobile-drawer');
    if (!toggleBtn || !drawer) return;

    function openDrawer() {
      drawer.classList.add('open');
      toggleBtn.setAttribute('aria-expanded', 'true');
      drawer.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }

    function closeDrawer() {
      drawer.classList.remove('open');
      toggleBtn.setAttribute('aria-expanded', 'false');
      drawer.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    toggleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (drawer.classList.contains('open')) closeDrawer();
      else openDrawer();
    });

    drawer.addEventListener('click', function (e) {
      if (e.target === drawer || e.target.closest('a')) {
        closeDrawer();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('open')) {
        closeDrawer();
        toggleBtn.focus();
      }
    });
  }

  /* ---------- Flip Cards (Intentional Click / Keyboard Toggle) ---------- */
  function initFlipCards() {
    var cards = document.querySelectorAll('.flip');
    Array.prototype.forEach.call(cards, function (card) {
      var front = card.querySelector('.face.front');
      var back = card.querySelector('.face.back');
      if (!front || !back) return;

      function setFlipped(flipped) {
        card.setAttribute('data-flipped', flipped ? 'true' : 'false');
        front.setAttribute('aria-hidden', flipped ? 'true' : 'false');
        back.setAttribute('aria-hidden', flipped ? 'false' : 'true');
      }

      setFlipped(false);

      card.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        var isFlipped = card.getAttribute('data-flipped') === 'true';
        setFlipped(!isFlipped);
      });

      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('a')) return;
          e.preventDefault();
          var isFlipped = card.getAttribute('data-flipped') === 'true';
          setFlipped(!isFlipped);
        }
      });
    });
  }

  /* ---------- Copy to Clipboard & Toast Alert ---------- */
  function initCopyToast() {
    var toast = document.getElementById('toast-alert');
    var toastTimer = null;

    function showToast(message) {
      if (!toast) return;
      var textEl = toast.querySelector('.toast-text');
      if (textEl) textEl.textContent = message || 'Copied to clipboard';
      toast.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toast.classList.remove('show');
      }, 2400);
    }

    document.addEventListener('click', function (e) {
      var copyBtn = e.target.closest('[data-copy]');
      if (!copyBtn) return;
      e.preventDefault();
      var textToCopy = copyBtn.getAttribute('data-copy');
      if (!textToCopy) return;

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textToCopy).then(function () {
          showToast('Copied ' + textToCopy);
        }).catch(function () {
          fallbackCopy(textToCopy);
        });
      } else {
        fallbackCopy(textToCopy);
      }
    });

    function fallbackCopy(text) {
      var temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand('copy');
        showToast('Copied ' + text);
      } catch (err) {
        prompt('Copy address:', text);
      }
      document.body.removeChild(temp);
    }
  }

  /* ---------- Skills Category Filtering ---------- */
  function initSkillsFilter() {
    var filterTabs = document.querySelectorAll('[data-skill-filter]');
    var skillGroups = document.querySelectorAll('.skill-group');
    if (!filterTabs.length || !skillGroups.length) return;

    Array.prototype.forEach.call(filterTabs, function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-skill-filter');

        Array.prototype.forEach.call(filterTabs, function (t) {
          var active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        Array.prototype.forEach.call(skillGroups, function (group) {
          var category = group.getAttribute('data-category');
          group.classList.toggle('hidden', target !== 'all' && category !== target);
        });
      });
    });
  }

  /* ---------- Back to Top Floating Button ---------- */
  function initBackToTop() {
    var topBtn = document.getElementById('back-to-top');
    if (!topBtn) return;

    window.addEventListener('scroll', function () {
      topBtn.classList.toggle('show', window.scrollY > 360);
    }, { passive: true });

    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function boot() {
    initTheme();
    initMobileDrawer();
    initFlipCards();
    initCopyToast();
    initSkillsFilter();
    initBackToTop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
