/* Shared by every page: branding, theme toggle, analytics, referral list. */
(function () {
  'use strict';
  var C = window.SITE_CONFIG || {};

  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  window.escapeHtml = esc;

  // ---- Branding ----
  if (C.siteName) $all('[data-site-name]').forEach(function (el) { el.textContent = C.siteName; });
  if (C.tagline) $all('[data-tagline]').forEach(function (el) { el.textContent = C.tagline; });
  $all('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  $all('[data-contact]').forEach(function (el) {
    if (C.contactUrl) el.href = C.contactUrl;
    else el.hidden = true;
  });

  // ---- Theme (light / dark) ----
  var THEME_KEY = 'cashclock.theme';
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    var btn = document.getElementById('themeToggle');
    if (btn) btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
  var toggle = document.getElementById('themeToggle');
  if (toggle) {
    setTheme(document.documentElement.dataset.theme || 'light');
    toggle.addEventListener('click', function () {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  }

  // ---- Analytics (GoatCounter: no cookies, no personal data) ----
  window.track = function (name, title) {
    try {
      if (window.goatcounter && window.goatcounter.count) {
        window.goatcounter.count({ path: name, title: title || name, event: true });
      }
    } catch (e) {}
  };
  if (C.goatcounterCode) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://gc.zgo.at/count.js';
    s.setAttribute('data-goatcounter', 'https://' + C.goatcounterCode + '.goatcounter.com/count');
    document.head.appendChild(s);
  }

  // ---- Thank-you card: tip link only if configured ----
  var tipPart = document.getElementById('tipPart');
  if (tipPart) {
    if (C.tipUrl) {
      var tl = document.getElementById('tipLink');
      tl.href = C.tipUrl;
      tl.addEventListener('click', function () { window.track('tip-click', 'Tip link click'); });
    } else {
      tipPart.hidden = true;
    }
  }

  // ---- "Find AI trainer work" list ----
  var box = document.getElementById('referrals');
  if (box) {
    var links = (C.referralLinks || []).filter(function (l) { return l && l.name && l.url; });
    var section = box.closest('section');
    if (!links.length) {
      if (section) section.hidden = true;
    } else {
      box.innerHTML = links.map(function (l) {
        var slug = String(l.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        return '<a class="ref-card" href="' + esc(l.url) + '" target="_blank" rel="sponsored noopener" data-ref="' + esc(slug) + '">' +
          '<span class="ref-top"><strong>' + esc(l.name) + '</strong>' +
          (l.pay ? '<span class="ref-pay">' + esc(l.pay) + '</span>' : '') + '</span>' +
          (l.description ? '<span class="ref-desc">' + esc(l.description) + '</span>' : '') +
          '<span class="ref-go">Apply &rarr;</span></a>';
      }).join('');
      box.addEventListener('click', function (e) {
        var a = e.target.closest('a[data-ref]');
        if (a) window.track('referral-' + a.getAttribute('data-ref'), 'Referral click: ' + a.querySelector('strong').textContent);
      });
      var disc = document.getElementById('refDisclosure');
      if (disc && C.referralDisclosure) disc.textContent = C.referralDisclosure;
    }
  }
})();
