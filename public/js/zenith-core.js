/* =====================================================================
   ZENITH — shared runtime
   Language switching (EN / MM / TH), header behaviour, mobile menu,
   scroll reveals, card tilt, icons and small helpers used by every page.
   Requires js/zenith-config.js and js/zenith-i18n.js to load first.
   ===================================================================== */
(function () {
  'use strict';

  var CFG = window.ZENITH_CONFIG || {};
  var DICT = window.ZENITH_I18N || { en: {} };
  var LANG_KEY = 'zenith-lang';
  var HTML_LANG = { en: 'en', mm: 'my', th: 'th' };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ------------------------------------------------------------------ */
  /* i18n                                                                */
  /* ------------------------------------------------------------------ */
  function detectLang() {
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) {}
    if (saved && DICT[saved]) return saved;
    var nav = (navigator.language || 'en').toLowerCase();
    if (nav.indexOf('my') === 0) return 'mm';
    if (nav.indexOf('th') === 0) return 'th';
    return 'en';
  }

  var I18n = window.ZenithI18n = window.ZenithI18n || {};
  I18n.lang = detectLang();
  I18n.onLangChange = I18n.onLangChange || null;

  /* Returns the string, or undefined when the key is unknown — pages rely
     on `t(key) || fallback`, so a missing key must stay falsy. */
  I18n.t = function (key) {
    if (!key) return undefined;
    var d = DICT[I18n.lang] || {};
    if (Object.prototype.hasOwnProperty.call(d, key)) return d[key];
    var en = DICT.en || {};
    if (Object.prototype.hasOwnProperty.call(en, key)) return en[key];
    return undefined;
  };

  /* Convenience: translate, then fall back, then substitute {vars}. */
  function tr(key, fallback, vars) {
    var s = I18n.t(key);
    if (s === undefined) s = fallback !== undefined ? fallback : key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }

  I18n.apply = function (root) {
    root = root || document;
    root.querySelectorAll('[data-i18n]').forEach(function (el) {
      var v = I18n.t(el.getAttribute('data-i18n'));
      if (v !== undefined) el.textContent = v;
    });
    root.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      var v = I18n.t(el.getAttribute('data-i18n-html'));
      if (v !== undefined) el.innerHTML = v;
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var v = I18n.t(el.getAttribute('data-i18n-placeholder'));
      if (v !== undefined) el.setAttribute('placeholder', v);
    });
    root.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      var v = I18n.t(el.getAttribute('data-i18n-aria'));
      if (v !== undefined) el.setAttribute('aria-label', v);
    });
    root.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      var v = I18n.t(el.getAttribute('data-i18n-title'));
      if (v !== undefined) el.setAttribute('title', v);
    });
  };

  function syncLangUI() {
    document.documentElement.setAttribute('lang', HTML_LANG[I18n.lang] || 'en');
    document.documentElement.setAttribute('data-lang', I18n.lang);
    document.querySelectorAll('.lang-switch [data-lang], [data-lang-group] [data-lang]').forEach(function (b) {
      var on = b.getAttribute('data-lang') === I18n.lang;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  I18n.setLang = function (lang) {
    if (!DICT[lang] || lang === I18n.lang) return;
    I18n.lang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
    syncLangUI();
    I18n.apply(document);
    if (typeof I18n.onLangChange === 'function') {
      try { I18n.onLangChange(lang, DICT[lang]); } catch (e) { console.error(e); }
    }
    document.dispatchEvent(new CustomEvent('zenith:lang', { detail: { lang: lang } }));
  };


  /* ------------------------------------------------------------------ */
  /* theme (light / dark / follow the device)                            */
  /* ------------------------------------------------------------------ */
  var THEME_KEY = 'zenith-theme';
  var darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var Theme = {
    pref: function () {
      var p = null;
      try { p = localStorage.getItem(THEME_KEY); } catch (e) {}
      return p === 'light' || p === 'dark' ? p : 'system';
    },
    current: function () { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; },
    set: function (pref) {
      try {
        if (pref === 'light' || pref === 'dark') localStorage.setItem(THEME_KEY, pref);
        else localStorage.removeItem(THEME_KEY);
      } catch (e) {}
      var root = document.documentElement;
      if (!reduceMotion) {
        root.classList.add('theme-anim');
        setTimeout(function () { root.classList.remove('theme-anim'); }, 400);
      }
      applyTheme();
    }
  };
  function applyTheme() {
    var p = Theme.pref();
    var dark = p === 'dark' || (p === 'system' && !!(darkMq && darkMq.matches));
    var root = document.documentElement;
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#F5F5F7');
    syncThemeUI();
    document.dispatchEvent(new CustomEvent('zenith:theme', { detail: { theme: dark ? 'dark' : 'light', pref: p } }));
  }
  function syncThemeUI() {
    var dark = Theme.current() === 'dark';
    document.querySelectorAll('.theme-btn').forEach(function (b) {
      var label = dark ? tr('theme.toLight', 'Switch to light mode') : tr('theme.toDark', 'Switch to dark mode');
      b.setAttribute('aria-label', label); b.setAttribute('title', label);
    });
    var p = Theme.pref();
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      var on = b.getAttribute('data-theme-set') === p;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.classList.toggle('active', on);
    });
  }
  if (darkMq) {
    var onMq = function () { if (Theme.pref() === 'system') applyTheme(); };
    if (darkMq.addEventListener) darkMq.addEventListener('change', onMq); else if (darkMq.addListener) darkMq.addListener(onMq);
  }
  function initTheme() {
    document.querySelectorAll('.theme-btn').forEach(function (b) {
      b.addEventListener('click', function () { Theme.set(Theme.current() === 'dark' ? 'light' : 'dark'); });
    });
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.addEventListener('click', function () { Theme.set(b.getAttribute('data-theme-set')); });
    });
    applyTheme();
    document.addEventListener('zenith:lang', syncThemeUI);
  }

  /* ------------------------------------------------------------------ */
  /* things this phone remembers (never sent anywhere)                   */
  /* ------------------------------------------------------------------ */
  var PLAYER_KEY = 'zenith-player', ORDERS_KEY = 'zenith-orders';
  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  var Store = {
    player: function () {
      var p = readJSON(PLAYER_KEY, null);
      return p && p.id && p.zone ? p : null;
    },
    savePlayer: function (p) {
      if (!p || !p.id || !p.zone) return;
      writeJSON(PLAYER_KEY, { id: String(p.id), zone: String(p.zone), ign: p.ign || '', at: Date.now() });
    },
    clearPlayer: function () { try { localStorage.removeItem(PLAYER_KEY); } catch (e) {} },
    orders: function () {
      var list = readJSON(ORDERS_KEY, []);
      if (!Array.isArray(list)) list = [];
      var last = null;
      try { last = localStorage.getItem('zenith-last-order'); } catch (e) {}
      if (last && !list.some(function (o) { return o.code === last; })) list.unshift({ code: last });
      return list.filter(function (o) { return o && o.code; });
    },
    addOrder: function (o) {
      if (!o || !o.code || /^DEMO-/.test(o.code)) return;
      var list = Store.orders().filter(function (x) { return x.code !== o.code; });
      list.unshift({ code: o.code, label: o.packageLabel || o.label || '', amount: o.amount, method: o.paymentMethod || o.method || '', at: o.at || Date.now() });
      writeJSON(ORDERS_KEY, list.slice(0, 20));
      try { localStorage.setItem('zenith-last-order', o.code); } catch (e) {}
    },
    clearOrders: function () {
      try { localStorage.removeItem(ORDERS_KEY); localStorage.removeItem('zenith-last-order'); } catch (e) {}
    }
  };

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    var c = CFG.currency || {};
    var num = Number(n) || 0;
    return num.toLocaleString(c.locale || 'en-US') + (c.suffix || '');
  }
  function amtValue(amt) {
    var nums = String(amt).match(/\d+(\.\d+)?/g);
    if (!nums) return 0;
    return nums.reduce(function (s, x) { return s + parseFloat(x); }, 0);
  }
  /* "50 + 50" → { base: 50, bonus: 50 }, "343" → { base: 343, bonus: 0 } */
  function splitAmt(amt) {
    var m = String(amt).match(/^\s*(\d[\d,]*)\s*\+\s*(\d[\d,]*)\s*$/);
    if (m) return { base: parseInt(m[1].replace(/,/g, ''), 10), bonus: parseInt(m[2].replace(/,/g, ''), 10) };
    var n = parseInt(String(amt).replace(/,/g, ''), 10);
    return { base: isNaN(n) ? 0 : n, bonus: 0, raw: isNaN(n) ? String(amt) : null };
  }
  function packImage(total) {
    var tiers = (CFG.diamond && CFG.diamond.imageTiers) || [];
    for (var i = 0; i < tiers.length; i++) if (total <= tiers[i].max) return tiers[i].img;
    return tiers.length ? tiers[tiers.length - 1].img : '';
  }
  /* "ZenithPlayer21" → "ZP", "aung" → "AU" */
  function initials(name) {
    var n = String(name || '').trim();
    if (!n) return 'ZP';
    var caps = n.match(/[A-Z]/g);
    if (caps && caps.length >= 2) return caps[0] + caps[1];
    var words = n.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
    return Array.from(n.replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 2).join('').toUpperCase() || 'ZP';
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var el = document.getElementById('z-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'z-toast'; el.className = 'z-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = 'z-toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'z-toast'; }, 2600);
  }

  /* ------------------------------------------------------------------ */
  /* icons (1.75px stroke, 24 grid)                                      */
  /* ------------------------------------------------------------------ */
  function svg(p, extra) {
    return '<svg class="zi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || '') + '>' + p + '</svg>';
  }
  var ICONS = {
    edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    copy: svg('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    menu: svg('<path d="M4 8h16M4 16h16"/>'),
    receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
    bolt: svg('<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>'),
    shield: svg('<path d="M12 3l7 3v5.5c0 4.3-2.9 8-7 9.5-4.1-1.5-7-5.2-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>'),
    headset: svg('<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3.5" y="13" width="4" height="6" rx="1.5"/><rect x="16.5" y="13" width="4" height="6" rx="1.5"/><path d="M18.5 19c0 1.1-1.3 2-3 2h-2.5"/>'),
    verified: svg('<path d="M12 2.8l2.3 1.7 2.8-.2.9 2.7 2.3 1.6-.9 2.7.9 2.7-2.3 1.6-.9 2.7-2.8-.2L12 21.2l-2.3-1.7-2.8.2-.9-2.7-2.3-1.6.9-2.7-.9-2.7 2.3-1.6.9-2.7 2.8.2z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>'),
    upload: svg('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
    alert: svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>'),
    chevron: svg('<path d="M9 6l6 6-6 6"/>'),
    gem: svg('<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18"/><path d="M9 4l3 5 3-5"/><path d="M12 9v11"/>'),
    lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
    user: svg('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.3-3.6 4.2-5.5 7.5-5.5s6.2 1.9 7.5 5.5"/>'),
    trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M9 21h6M10 17h4v4h-4z"/>'),
    calendar: svg('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
    chat: svg('<path d="M5 18.5V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9z"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    share: svg('<circle cx="17.5" cy="5.5" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="M8.7 10.8l6.6-4M8.7 13.2l6.6 4"/>'),
    external: svg('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
    news: svg('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 9h8M8 13h8M8 17h5"/>'),
    gift: svg('<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11"/><path d="M12 9c-1.5-3-5-4-5-1.5S10 9 12 9zM12 9c1.5-3 5-4 5-1.5S14 9 12 9z"/>'),
    doc: svg('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>'),
    privacy: svg('<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
    moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
    globe: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>'),
    back: svg('<path d="M15 6l-6 6 6 6"/>'),
  };

  /* ------------------------------------------------------------------ */
  /* order status (shared by checkout and the order-status page)         */
  /* ------------------------------------------------------------------ */
  var STEP_ORDER = ['pending', 'verifying', 'processing', 'completed'];
  var STATUS_EN = { pending: 'Pending', verifying: 'Verifying', processing: 'Processing', completed: 'Completed', failed: 'Failed' };
  var STEP_EN = { pending: 'Order placed', verifying: 'Verifying payment', processing: 'Sending diamonds', completed: 'Diamonds delivered', failed: 'Payment not confirmed' };
  var TITLE_EN = { pending: 'Order received', verifying: 'Verifying payment', processing: 'Sending your diamonds', completed: 'Diamonds delivered', failed: 'Payment not confirmed' };
  var RING = { pending: 22, verifying: 55, processing: 82, completed: 100, failed: 100 };
  function customerStatus(raw) {
    var map = CFG.orderStatusMap || {};
    var k = String(raw || 'pending').toLowerCase();
    return map[k] || (STEP_ORDER.indexOf(k) >= 0 || k === 'failed' ? k : 'verifying');
  }
  function statusChip(status) {
    return '<span class="status-chip s-' + esc(status) + '">' + esc(tr('order.status.' + status, STATUS_EN[status] || status)) + '</span>';
  }
  function orderImage(order) {
    var total = amtValue(order.packageLabel || order.label || '');
    return total > 0 ? packImage(total) : 'assets/img/diamond-hero.webp';
  }
  /* The order view used after checkout and on the Orders page:
     a progress ring, a plain-language title, a vertical timeline and the
     order details. Nothing here claims a payment succeeded unless the
     backend has said so (status comes from the order record). */
  function renderOrder(container, order, opts) {
    opts = opts || {};
    var status = customerStatus(order.status);
    var failed = status === 'failed';
    var reached = failed ? 1 : STEP_ORDER.indexOf(status);
    var steps = STEP_ORDER.map(function (s, i) {
      var cls = i < reached || (status === 'completed' && i === reached) ? 'done' : (i === reached ? 'active' : '');
      var key = s;
      if (failed && i === 1) { cls = 'failed'; key = 'failed'; }
      if (failed && i > 1) cls = 'muted';
      var icon = cls === 'done' ? ICONS.check : (cls === 'failed' ? ICONS.close : '');
      return '<li class="os-step ' + cls + '"' + (cls === 'active' ? ' aria-current="step"' : '') + '><span class="os-dot">' + icon + '</span>' +
        '<span class="os-label">' + esc(tr('order.step.' + key, STEP_EN[key])) + '</span></li>';
    }).join('');

    var rows = [];
    var pid = order.gameId || order.playerId;
    if (pid) rows.push([tr('order.row.player', 'Player ID'), pid + (order.serverId || order.zoneId ? ' (' + (order.serverId || order.zoneId) + ')' : '')]);
    if (order.ignName) rows.push([tr('order.row.ign', 'In-game name'), order.ignName]);
    if (order.packageLabel) rows.push([tr('order.row.package', 'Package'), order.packageLabel]);
    if (order.paymentMethod) rows.push([tr('order.row.payment', 'Payment method'), order.paymentMethod]);
    if (order.amount != null) rows.push([tr('order.row.total', 'Total'), money(order.amount)]);

    var code = order.code || order.orderCode || '';
    var help = opts.help === false ? '' :
      '<a class="os-help" data-contact="telegram" href="https://t.me/' + esc((CFG.contact || {}).telegram || '') + '" target="_blank" rel="noopener">' +
      '<img src="assets/telegram-icon.png" alt="" width="22" height="22"><span>' + esc(tr('order.help', 'Need help? Message us')) + '</span></a>';
    var voucherBtn = status === 'completed' && opts.voucher !== false && !opts.demo
      ? '<button type="button" class="btn btn-primary btn-block os-voucher">' + ICONS.receipt + '<span>' + esc(tr('voucher.view', 'View voucher')) + '</span></button>' : '';
    container.innerHTML =
      '<div class="os is-' + status + (failed ? ' is-failed' : '') + (status === 'completed' ? ' is-done' : '') + '">' +
        (opts.demo ? '<p class="os-demo">' + ICONS.info + '<span>' + esc(tr('order.demo', 'Demo order — nothing was sent and no payment was taken.')) + '</span></p>' : '') +
        '<div class="os-hero">' +
          '<div class="os-ring" style="--p:' + RING[status] + '" aria-hidden="true"><div class="os-ring-in"><img src="' + esc(orderImage(order)) + '" alt=""></div></div>' +
          '<h3 class="os-title">' + esc(tr('order.title.' + status, TITLE_EN[status])) + '</h3>' +
          '<p class="os-note">' + esc(tr('order.note.' + status, '')) + '</p>' +
        '</div>' +
        '<div class="os-head">' +
          '<div><span class="os-k">' + esc(tr('order.number', 'Order number')) + '</span>' +
          '<span class="os-code">' + esc(code) + '</span></div>' +
          '<div class="os-right"><span class="os-status" role="status">' + statusChip(status) + '</span>' +
          (code ? '<button type="button" class="icon-btn os-copy" data-copy="' + esc(code) + '" aria-label="' + esc(tr('order.copy', 'Copy order number')) + '">' + ICONS.copy + '</button>' : '') +
          '</div>' +
        '</div>' +
        '<ol class="os-steps" aria-label="' + esc(tr('order.progress', 'Order progress')) + '">' + steps + '</ol>' +
        (rows.length ? '<dl class="os-rows">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' : '') +
        voucherBtn + help +
      '</div>';
    var vb = container.querySelector('.os-voucher');
    if (vb) vb.addEventListener('click', function () { openVoucher(order); });
    var cb = container.querySelector('.os-copy');
    if (cb) cb.addEventListener('click', function () {
      copyText(cb.getAttribute('data-copy')).then(function () { toast(tr('order.copied', 'Order number copied')); });
    });
    return status;
  }


  /* ------------------------------------------------------------------ */
  /* payment voucher (shown once an order is confirmed)                  */
  /* ------------------------------------------------------------------ */
  var LIBS = {
    qr: 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
    h2c: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
  };
  var libPromises = {};
  function loadLib(key, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (!libPromises[key]) libPromises[key] = new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = LIBS[key]; sc.async = true;
      sc.onload = function () { res(window[globalName]); }; sc.onerror = function () { libPromises[key] = null; rej(new Error('load')); };
      document.head.appendChild(sc);
    });
    return libPromises[key];
  }
  var vcReturn = null;
  function voucherEl() {
    var el = document.getElementById('vc-overlay');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'vc-overlay'; el.id = 'vc-overlay'; el.hidden = true;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'vc-title');
    el.innerHTML =
      '<div class="vc-wrap">' +
        '<button type="button" class="icon-btn vc-close" aria-label="Close">' + ICONS.close + '</button>' +
        '<div class="vc" id="vc-ticket">' +
          '<div class="vc-top"><span class="vc-brand"><img src="assets/img/zenith-mark-black.png" alt="" width="22" height="25"><span><b>Zenith Esports</b><small>' + esc((CFG.siteUrl || 'https://zenithwbf.com').replace(/^https?:\/\//, '')) + '</small></span></span>' +
          '<span class="vc-tag" data-vc="tag"></span></div>' +
          '<div class="vc-status"><span class="vc-check">' + ICONS.check + '</span><p id="vc-title" data-vc="confirmed"></p><b class="vc-code" data-vc-v="code"></b></div>' +
          '<div class="vc-perf" aria-hidden="true"></div>' +
          '<dl class="vc-rows">' +
            ['package', 'amount', 'gameid', 'date', 'method'].map(function (k) {
              return '<div><dt data-vc="' + k + '"></dt><dd data-vc-v="' + k + '"></dd></div>';
            }).join('') +
          '</dl>' +
          '<div class="vc-foot"><div class="vc-qr" id="vc-qr"></div><p data-vc="note"></p></div>' +
        '</div>' +
        '<button type="button" class="btn btn-white btn-block vc-save"></button>' +
      '</div>';
    document.body.appendChild(el);
    var close = function () { el.hidden = true; document.body.classList.remove('pop-open'); if (vcReturn && vcReturn.focus) vcReturn.focus(); };
    el.querySelector('.vc-close').addEventListener('click', close);
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !el.hidden) close(); });
    el.querySelector('.vc-save').addEventListener('click', function () {
      var btn = this; btn.classList.add('is-loading');
      loadLib('h2c', 'html2canvas').then(function (h2c) {
        return h2c(document.getElementById('vc-ticket'), { backgroundColor: null, scale: 2 });
      }).then(function (canvas) {
        var a = document.createElement('a');
        a.download = 'zenith-voucher-' + (el.querySelector('[data-vc-v="code"]').textContent || 'order') + '.png';
        a.href = canvas.toDataURL('image/png'); a.click();
      }).catch(function () { toast(tr('voucher.savefail', 'Could not save the image. Take a screenshot instead.')); })
        .then(function () { btn.classList.remove('is-loading'); });
    });
    return el;
  }
  function openVoucher(order) {
    var el = voucherEl();
    var L = {
      tag: ['diamond.voucher.tag', 'Voucher'], confirmed: ['diamond.voucher.confirmed', 'Payment confirmed'],
      package: ['diamond.voucher.package', 'Package'], amount: ['diamond.voucher.amount', 'Amount'],
      gameid: ['diamond.voucher.gameid', 'Game ID'], date: ['diamond.voucher.date', 'Date'],
      method: ['diamond.voucher.method', 'Payment method'],
      note: ['diamond.voucher.note', 'Scan to visit Zenith Esports. Keep this voucher until your diamonds are delivered.']
    };
    Object.keys(L).forEach(function (k) { var n = el.querySelector('[data-vc="' + k + '"]'); if (n) n.textContent = tr(L[k][0], L[k][1]); });
    el.querySelector('.vc-save').textContent = tr('diamond.voucher.save', 'Save voucher as image');
    var when = new Date(order.createdAt || order.at || Date.now());
    var V = {
      code: order.code || '', package: order.packageLabel || '', amount: order.amount != null ? money(order.amount) : '',
      gameid: (order.gameId || '') + (order.serverId ? ' (' + order.serverId + ')' : ''),
      date: when.toLocaleString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
      method: order.paymentMethod || ''
    };
    Object.keys(V).forEach(function (k) { var n = el.querySelector('[data-vc-v="' + k + '"]'); if (n) n.textContent = V[k]; });
    var qr = document.getElementById('vc-qr');
    if (!qr.firstChild) {
      loadLib('qr', 'QRCode').then(function (QR) {
        if (qr.firstChild) return;
        new QR(qr, { text: CFG.siteUrl || 'https://zenithwbf.com', width: 240, height: 240, colorDark: '#000000', colorLight: '#FFFFFF' });
      }).catch(function () { qr.hidden = true; });
    }
    vcReturn = document.activeElement;
    el.hidden = false; document.body.classList.add('pop-open');
    el.querySelector('.vc-close').focus();
  }

  /* ------------------------------------------------------------------ */
  /* header, menu, reveals, tilt                                         */
  /* ------------------------------------------------------------------ */
  function initHeader() {
    var header = document.getElementById('site-header');
    if (header) {
      var onScroll = function () { header.classList.toggle('scrolled', window.scrollY > 8); };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    var btn = document.getElementById('mobile-menu-btn');
    var nav = document.getElementById('main-nav');
    if (btn && nav) {
      btn.addEventListener('click', function () {
        var open = !document.body.classList.contains('menu-open');
        document.body.classList.toggle('menu-open', open);
        nav.classList.toggle('mobile-open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      nav.querySelectorAll('a').forEach(function (a) {
        a.addEventListener('click', function () {
          document.body.classList.remove('menu-open'); nav.classList.remove('mobile-open');
          btn.setAttribute('aria-expanded', 'false');
        });
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && document.body.classList.contains('menu-open')) btn.click();
      });
    }
    document.querySelectorAll('.lang-switch [data-lang], [data-lang-group] [data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { I18n.setLang(b.getAttribute('data-lang')); });
    });
    /* mark the current page in the top nav and the bottom tab bar */
    /* pages are served at clean URLs (/news) and as files (news.html) */
    function pageKey(p) {
      p = String(p || '').split('#')[0].split('?')[0];
      p = (p.split('/').pop() || 'index').toLowerCase();
      return p.indexOf('.') < 0 ? p + '.html' : p;
    }
    var here = pageKey(location.pathname);
    var map = { 'tournament-detail.html': 'tournament.html', 'register.html': 'tournament.html' };
    var target = map[here] || here;
    document.querySelectorAll('.main-nav a').forEach(function (a) {
      var href = pageKey(a.getAttribute('href'));
      if (href === target) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
    });
    var TAB = {
      'index.html': 'home', 'diamond-plan.html': 'topup', 'order-status.html': 'orders',
      'tournament.html': 'events', 'tournament-detail.html': 'events', 'register.html': 'events',
      'more.html': 'more', 'news.html': 'more', 'customer-service.html': 'more', 'terms.html': 'more', 'privacy.html': 'more'
    };
    var tab = TAB[here];
    document.querySelectorAll('.tabbar [data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page');
    });
  }

  function initReveal() {
    var els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  }

  /* Subtle 3D tilt on fine pointers. Call again after re-rendering cards. */
  function bindTilt(root, selector, max) {
    if (reduceMotion || !finePointer) return;
    max = max || 5;
    (root || document).querySelectorAll(selector).forEach(function (card) {
      if (card.__tilt) return; card.__tilt = true;
      var raf = 0;
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(function () {
          card.style.setProperty('--tx', (px * max * 2).toFixed(2) + 'deg');
          card.style.setProperty('--ty', (-py * max * 2).toFixed(2) + 'deg');
          card.style.setProperty('--gx', ((px + 0.5) * 100).toFixed(1) + '%');
          card.style.setProperty('--gy', ((py + 0.5) * 100).toFixed(1) + '%');
        });
      });
      card.addEventListener('pointerleave', function () {
        cancelAnimationFrame(raf);
        card.style.setProperty('--tx', '0deg'); card.style.setProperty('--ty', '0deg');
      });
    });
  }

  /* FAQ accordions: <details> already work without JS; this only keeps one
     open at a time inside a [data-accordion] group. */
  function initAccordions() {
    document.querySelectorAll('[data-accordion]').forEach(function (group) {
      group.addEventListener('toggle', function (e) {
        if (e.target.tagName !== 'DETAILS' || !e.target.open) return;
        group.querySelectorAll('details[open]').forEach(function (d) { if (d !== e.target) d.open = false; });
      }, true);
    });
  }

  /* Escape closes the top-most open dialog (admin forms, passcode prompt). */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelectorAll('.modal-overlay.show');
    if (open.length) { open[open.length - 1].classList.remove('show'); e.stopPropagation(); }
  });

  function fillContactLinks() {
    var c = CFG.contact || {};
    document.querySelectorAll('[data-contact="telegram"]').forEach(function (a) {
      a.href = 'https://t.me/' + c.telegram;
      var v = a.querySelector('[data-contact-value]'); if (v) v.textContent = '@' + c.telegram;
    });
    document.querySelectorAll('[data-contact="viber"]').forEach(function (a) {
      a.href = c.viberLink;
      var v = a.querySelector('[data-contact-value]'); if (v) v.textContent = c.viberDisplay;
    });
  }

  /* ------------------------------------------------------------------ */
  window.Zenith = {
    config: CFG, t: tr, esc: esc, money: money, amtValue: amtValue, splitAmt: splitAmt,
    packImage: packImage, copyText: copyText, initials: initials, toast: toast, icons: ICONS,
    bindTilt: bindTilt, renderOrder: renderOrder, customerStatus: customerStatus, statusChip: statusChip,
    orderImage: orderImage, theme: Theme, store: Store, openVoucher: openVoucher,
    reduceMotion: reduceMotion, finePointer: finePointer,
  };

  /* Static translations must be in place before page scripts render. */
  syncLangUI();
  I18n.apply(document);
  initTheme();
  initHeader();
  initAccordions();
  fillContactLinks();
  document.querySelectorAll('[data-icon]').forEach(function (el) {
    var ic = ICONS[el.getAttribute('data-icon')]; if (ic) el.innerHTML = ic;
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReveal);
  else initReveal();
  document.documentElement.classList.add('js');
})();
