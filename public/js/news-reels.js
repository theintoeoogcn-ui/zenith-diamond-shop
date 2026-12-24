/* =====================================================================
   ZENITH — video player for the News page.
   Full-screen, one video at a time; swipe (or scroll, or arrow keys) for
   the next. Plays the channel's videos from /api/news/:id/video.
   Loaded after the page's own script and shares its helpers (t, escapeHtml,
   linkify, getMyReaction, setMyReaction, markViewed, timeAgo, posts).
   ===================================================================== */
(function () {
  'use strict';
  var I = Zenith.icons;
  var svg = function (p, fill) {
    return '<svg viewBox="0 0 24 24" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  };
  var HEART = '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>';
  var SOUND_ON = svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>');
  var SOUND_OFF = svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>');
  var PLAY = svg('<path d="M8 5.5v13l10.5-6.5z"/>', true);

  var items = [];        // [{ post, i, secs }], newest first
  var root = null, scroller = null, current = -1, muted = false, observer = null, opener = null;

  function mediaUrl(it, what) { return '/api/news/' + encodeURIComponent(it.post.id) + '/' + what + '?i=' + it.i; }
  function clock(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function likes(p) { return Object.keys(p.reactions || {}).reduce(function (n, k) { return n + p.reactions[k]; }, 0); }
  function slides() { return scroller ? scroller.children : []; }

  function load() {
    return fetch('/api/news?videos=1').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (list) {
      items = [];
      list.forEach(function (post) {
        post.tg.play.forEach(function (secs, i) { if (secs) items.push({ post: post, i: i, secs: secs }); });
      });
    }).catch(function () { /* keep what we have */ });
  }

  /* ---------- strip of covers above the feed ---------- */
  function renderStrip() {
    var el = document.getElementById('video-strip');
    el.hidden = !items.length;
    if (!items.length) return;
    el.innerHTML = '<h2>' + escapeHtml(t('news.videos', 'Videos')) + '</h2><div class="vs-row">' + items.slice(0, 15).map(function (it) {
      return '<button type="button" class="vs-item" data-open="' + escapeHtml(it.post.id) + '" data-i="' + it.i + '">' +
        '<img src="' + mediaUrl(it, 'media') + '" alt="" loading="lazy" decoding="async">' +
        '<span class="vs-time">' + clock(it.secs) + '</span><span class="vs-title">' + escapeHtml(it.post.title) + '</span></button>';
    }).join('') + '</div>';
  }

  /* ---------- player ---------- */
  function slideHtml(it, n) {
    var p = it.post, cover = mediaUrl(it, 'media'), long = (p.title + p.body).length > 90;
    return '<section class="rl-slide" data-n="' + n + '" aria-label="' + escapeHtml(p.title) + '">' +
      '<div class="rl-stage"><img class="rl-blur" src="' + cover + '" alt="" loading="lazy">' +
      '<video playsinline loop preload="none" poster="' + cover + '"></video>' +
      '<button type="button" class="rl-hit" data-act="toggle" aria-label="' + escapeHtml(t('news.video.toggle', 'Play or pause')) + '"></button>' +
      '<span class="rl-big">' + PLAY + '</span><span class="rl-spin"></span>' +
      '<div class="rl-error"><p>' + escapeHtml(t('news.video.error', 'This video could not play here.')) + '</p>' +
      '<button type="button" data-act="retry">' + escapeHtml(t('news.video.retry', 'Try again')) + '</button>' +
      '<a href="' + escapeHtml(p.link) + '" target="_blank" rel="noopener">' + escapeHtml(t('news.telegram.open', 'View on Telegram')) + '</a></div>' +
      '<div class="rl-info"><div class="rl-text"><b>' + escapeHtml(p.title) + '</b><span class="rl-date">' + timeAgo(p.createdAt) + '</span>' +
      (p.body ? '<div class="rl-body">' + linkify(escapeHtml(p.body)) + '</div>' : '') + '</div>' +
      (long ? '<button type="button" class="rl-more" data-act="more">' + escapeHtml(t('news.video.more', 'Show more')) + '</button>' : '') + '</div>' +
      '<div class="rl-seek"><input type="range" min="0" max="1000" value="0" step="1" aria-label="' + escapeHtml(t('news.video.seek', 'Position in video')) + '"><span class="rl-clock">' + clock(it.secs) + '</span></div></div>' +
      '<div class="rl-rail">' +
      '<button type="button" class="rl-like" data-act="like" aria-label="' + escapeHtml(t('news.react.default', 'React')) + '"><i>' + svg(HEART, true) + '</i><span></span></button>' +
      '<button type="button" data-act="comments" aria-label="' + escapeHtml(t('news.video.comments', 'Comments')) + '"><i>' + I.chat + '</i><span class="rl-cc"></span></button>' +
      '<button type="button" data-act="share" aria-label="' + escapeHtml(t('news.share.btn', 'Share')) + '"><i>' + I.share + '</i><span>' + escapeHtml(t('news.share.btn', 'Share')) + '</span></button>' +
      '<a href="' + escapeHtml(p.link) + '" target="_blank" rel="noopener" aria-label="' + escapeHtml(t('news.telegram.open', 'View on Telegram')) + '"><i>' + I.external + '</i><span>Telegram</span></a>' +
      '</div></section>';
  }

  function counts(n) {
    var s = slides()[n], p = items[n] && items[n].post;
    if (!s || !p) return;
    s.querySelector('.rl-like').classList.toggle('on', !!getMyReaction(p.id));
    s.querySelector('.rl-like span').textContent = likes(p);
    s.querySelector('.rl-cc').textContent = (p.comments || []).length;
  }

  function attach(n, preload) {
    var s = slides()[n]; if (!s) return null;
    var v = s.querySelector('video');
    v.preload = preload;
    if (!v.getAttribute('src')) { v.src = mediaUrl(items[n], 'video'); }
    return v;
  }
  function detach(n) {
    var v = slides()[n].querySelector('video');
    if (v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); }
    slides()[n].classList.remove('failed', 'busy', 'paused');
  }

  function play(n) {
    var v = attach(n, 'auto'), s = slides()[n];
    v.muted = muted;
    s.classList.remove('failed', 'paused');
    var p = v.play();
    if (p) p.catch(function (e) {
      if (n !== current || e.name !== 'NotAllowedError') return;
      // The browser only allows silent playback before the visitor taps.
      if (!muted) { setMuted(true); play(n); } else s.classList.add('paused');
    });
  }

  function setMuted(on) {
    muted = on;
    var b = root.querySelector('.rl-mute');
    b.innerHTML = on ? SOUND_OFF : SOUND_ON;
    b.setAttribute('aria-label', on ? t('news.video.unmute', 'Turn sound on') : t('news.video.mute', 'Turn sound off'));
    if (current >= 0) slides()[current].querySelector('video').muted = on;
  }

  function show(n) {
    if (n === current) return;
    current = n;
    for (var k = 0; k < items.length; k++) {
      if (k === n) continue;
      if (Math.abs(k - n) > 1) detach(k); else slides()[k].querySelector('video').pause();
    }
    play(n);
    if (items[n + 1]) attach(n + 1, 'metadata');
    history.replaceState(history.state, '', '#video-' + items[n].post.id + (items[n].i ? '-' + items[n].i : ''));
    closeComments();
    var id = items[n].post.id;
    if (!getViewedIds().includes(id)) { markViewed(id); fetch('/api/news/' + id + '/view', { method: 'POST' }).catch(function () {}); }
  }

  function goTo(n, instant) {
    if (n < 0 || n >= items.length) return;
    scroller.scrollTo({ top: n * scroller.clientHeight, behavior: instant || Zenith.reduceMotion ? 'instant' : 'smooth' });
  }

  function build() {
    root = document.createElement('div');
    root.className = 'reels';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', t('news.videos', 'Videos'));
    root.innerHTML = '<div class="rl-top"><button type="button" class="rl-close" data-act="close" aria-label="' + escapeHtml(t('news.video.close', 'Close')) + '">' + I.close + '</button>' +
      '<b>' + escapeHtml(t('news.videos', 'Videos')) + '</b><button type="button" class="rl-mute" data-act="mute"></button></div>' +
      '<div class="rl-scroll" tabindex="-1">' + items.map(slideHtml).join('') + '</div>' +
      '<div class="rl-sheet" hidden><div class="rl-sheet-in"><header><b></b><button type="button" data-act="hide-comments" aria-label="' + escapeHtml(t('news.video.close', 'Close')) + '">' + I.close + '</button></header>' +
      '<div class="rl-list"></div><form><input type="text" name="name" maxlength="40" placeholder="' + escapeHtml(t('news.comment.name', 'Your name (optional)')) + '">' +
      '<input type="text" name="text" maxlength="500" placeholder="' + escapeHtml(t('news.comment.placeholder', 'Write a comment...')) + '"><button>' + escapeHtml(t('news.comment.send', 'Send')) + '</button></form></div></div>';
    document.body.appendChild(root);
    scroller = root.querySelector('.rl-scroll');

    Array.prototype.forEach.call(slides(), function (s, n) {
      var v = s.querySelector('video'), seek = s.querySelector('.rl-seek input'), clockEl = s.querySelector('.rl-clock'), dragging = false;
      counts(n);
      function shape(w, h) { if (w && h) s.classList.toggle('wide', w > h); }
      s.querySelector('.rl-blur').addEventListener('load', function () { shape(this.naturalWidth, this.naturalHeight); });
      v.addEventListener('loadedmetadata', function () { shape(v.videoWidth, v.videoHeight); });
      v.addEventListener('waiting', function () { s.classList.add('busy'); });
      ['playing', 'canplay', 'pause'].forEach(function (e) { v.addEventListener(e, function () { s.classList.remove('busy'); }); });
      v.addEventListener('playing', function () { s.classList.remove('paused'); });
      v.addEventListener('error', function () { if (v.getAttribute('src')) { s.classList.remove('busy'); s.classList.add('failed'); } });
      v.addEventListener('timeupdate', function () {
        if (dragging || !v.duration) return;
        seek.value = v.currentTime / v.duration * 1000;
        seek.style.setProperty('--p', seek.value / 10 + '%');
        clockEl.textContent = clock(v.currentTime) + ' / ' + clock(v.duration);
      });
      seek.addEventListener('input', function () { dragging = true; seek.style.setProperty('--p', seek.value / 10 + '%'); if (v.duration) clockEl.textContent = clock(seek.value / 1000 * v.duration) + ' / ' + clock(v.duration); });
      seek.addEventListener('change', function () { dragging = false; if (v.duration) v.currentTime = seek.value / 1000 * v.duration; });
    });

    root.addEventListener('click', onClick);
    root.querySelector('form').addEventListener('submit', sendComment);
    observer = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) show(Number(e.target.dataset.n)); });
    }, { root: scroller, threshold: 0.6 });
  }

  function onClick(e) {
    if (e.target.classList.contains('rl-sheet')) return closeComments();
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act, s = slides()[current], it = items[current];
    if (act === 'close') close();
    else if (act === 'mute') setMuted(!muted);
    else if (act === 'toggle') togglePlay();
    else if (act === 'retry') { detach(current); play(current); }
    else if (act === 'more') {
      var open = s.classList.toggle('open');
      b.textContent = open ? t('news.video.less', 'Show less') : t('news.video.more', 'Show more');
    }
    else if (act === 'like') like(it.post, current);
    else if (act === 'comments') openComments();
    else if (act === 'hide-comments') closeComments();
    else if (act === 'share') share(it);
  }

  function togglePlay() {
    var s = slides()[current], v = s.querySelector('video');
    if (v.paused) play(current); else { v.pause(); s.classList.add('paused'); }
  }

  /* Likes use the same reactions as the feed: the heart is "love". */
  function like(post, n) {
    var previousType = getMyReaction(post.id), type = previousType ? null : 'love';
    fetch('/api/news/' + post.id + '/react', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: type, previousType: previousType }),
    }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      setMyReaction(post.id, type);
      sync(post, { reactions: d.reactions });
      counts(n);
    }).catch(function () {});
  }
  // Keep the feed's copy of the post in step.
  function sync(post, patch) {
    Object.assign(post, patch);
    var q = posts.find(function (x) { return x.id === post.id; });
    if (q) Object.assign(q, patch);
  }

  function share(it) {
    var url = location.origin + location.pathname + '#video-' + it.post.id + (it.i ? '-' + it.i : '');
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { navigator.share({ title: it.post.title, url: url }).catch(function () {}); return; }
    navigator.clipboard.writeText(url).then(function () { Zenith.toast(t('news.share.copied', 'Link copied!')); });
  }

  /* ---------- comments ---------- */
  function drawComments() {
    var list = items[current].post.comments || [];
    root.querySelector('.rl-sheet header b').textContent = t('news.video.comments', 'Comments') + ' (' + list.length + ')';
    root.querySelector('.rl-list').innerHTML = list.length ? list.map(function (c) {
      return '<div class="rl-c"><b>' + escapeHtml(c.name) + '</b> <small>' + timeAgo(c.createdAt) + '</small><p>' + escapeHtml(c.text) + '</p></div>';
    }).join('') : '<p class="rl-none">' + escapeHtml(t('news.comments.empty', 'No comments yet — be the first!')) + '</p>';
  }
  function openComments() { drawComments(); root.querySelector('.rl-sheet').hidden = false; }
  function closeComments() { if (root) root.querySelector('.rl-sheet').hidden = true; }
  function sendComment(e) {
    e.preventDefault();
    var f = e.target, n = current, post = items[n].post, text = f.elements.text.value.trim(), btn = f.querySelector('button');
    if (!text) return f.elements.text.focus();
    btn.disabled = true;
    fetch('/api/news/' + post.id + '/comments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.elements.name.value.trim(), text: text }),
    }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      sync(post, { comments: d.comments });
      f.elements.text.value = '';
      counts(n);
      if (n === current) { drawComments(); var l = root.querySelector('.rl-list'); l.scrollTop = l.scrollHeight; }
    }).catch(function () { Zenith.toast(t('news.error.comment', 'Could not post your comment. Please try again.')); })
      .finally(function () { btn.disabled = false; });
  }

  /* ---------- open / close ---------- */
  function find(id, i) { return items.findIndex(function (x) { return x.post.id === id && x.i === i; }); }

  function open(id, i, fromLink) {
    if (root) return;
    var n = find(id, i || 0);
    if (n < 0) return;
    opener = document.activeElement;
    build();
    document.documentElement.classList.add('reels-open');
    setMuted(false);
    // The phone's Back button should close the player, not leave the page.
    if (!fromLink) history.pushState({ reels: 1 }, '', '#video-' + id);
    goTo(n, true);
    show(n);
    Array.prototype.forEach.call(slides(), function (s) { observer.observe(s); });
    root.querySelector('.rl-close').focus({ preventScroll: true });
  }

  function teardown() {
    if (!root) return;
    observer.disconnect();
    for (var k = 0; k < items.length; k++) detach(k);
    root.remove();
    root = scroller = observer = null; current = -1;
    document.documentElement.classList.remove('reels-open');
    renderFeed();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  function close() {
    if (history.state && history.state.reels) history.back(); // popstate tears down
    else { history.replaceState(null, '', location.pathname); teardown(); }
  }
  window.addEventListener('popstate', teardown);

  document.addEventListener('keydown', function (e) {
    if (!root) return;
    var sheetOpen = !root.querySelector('.rl-sheet').hidden;
    if (e.key === 'Escape') { e.preventDefault(); return sheetOpen ? closeComments() : close(); }
    if (e.key === 'Tab') {
      // Keep keyboard focus inside the player, on the current video.
      var scope = sheetOpen ? [root.querySelector('.rl-sheet')] : [root.querySelector('.rl-top'), slides()[current]];
      var f = scope.reduce(function (a, el) { return a.concat(Array.prototype.filter.call(el.querySelectorAll('button,a[href],input'), function (x) { return x.offsetParent; })); }, []);
      var at = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus({ preventScroll: true });
      return;
    }
    if (sheetOpen || /INPUT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); goTo(current + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goTo(current - 1); }
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'm') setMuted(!muted);
  });
  // Rotating the phone changes the slide height; stay on the same video.
  window.addEventListener('resize', function () { if (root && current >= 0 && root.querySelector('.rl-sheet').hidden) goTo(current, true); });
  document.addEventListener('visibilitychange', function () {
    if (root && document.hidden && current >= 0) { var s = slides()[current]; s.querySelector('video').pause(); s.classList.add('paused'); }
  });

  // Covers in the strip and in the feed.
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (!b) return;
    var id = b.dataset.open, i = Number(b.dataset.i) || 0;
    if (find(id, i) >= 0) open(id, i);
    else load().then(function () { open(id, i); });
  });

  function openLink() {
    var m = /^#video-(T-\d+)(?:-(\d+))?$/.exec(location.hash);
    if (m) open(m[1], Number(m[2]) || 0, true);
  }
  load().then(function () { renderStrip(); openLink(); });
  window.NewsReels = { relabel: renderStrip };
})();
