// Copies posts from the public Telegram channel into the News page.
//
// It reads the channel's public web preview (https://t.me/s/<channel>), so it
// needs no bot token, no channel-admin rights and no passcode. The Bot API was
// the other option, but it can't see anything posted before the bot joined,
// and it drops updates that go unread for 24 hours (this server sleeps).
//
// First run: walks back through every page and imports the whole channel.
// After that: checks for new posts on boot and every few minutes. `lastId` is
// the newest Telegram post already handled, so anything posted while the
// server was asleep is picked up on the next check, and a post the admin
// deletes from News never comes back.
//
// Photos are NOT stored with the post. News is saved as one JSON blob in
// Google Sheets, and hundreds of base64 photos would make every save tens of
// megabytes. Only the number/kind of media is stored; getMedia() fetches the
// picture from Telegram when someone first looks at it and keeps it on disk.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const newsDb = require('./newsDb');
const telegramFetch = require('./telegramFetch');
const sheetsStore = require('./sheetsStore');
const { hydrate, sync } = require('./persistentStore');
const telegramVideo = require('./telegramVideo');

// Set TELEGRAM_NEWS_CHANNEL=off to stop importing.
const CHANNEL = (process.env.TELEGRAM_NEWS_CHANNEL || 'WBF_AMATEURCUP').trim().replace(/^@/, '');
const ENABLED = /^[A-Za-z]\w{3,31}$/.test(CHANNEL) && CHANNEL.toLowerCase() !== 'off';
const BASE = process.env.TELEGRAM_BASE_URL || 'https://t.me'; // overridden in tests only
// Old diamond price posts (Jul-Aug 2026) that would mislead customers now.
// Add more post numbers with TELEGRAM_NEWS_SKIP=123,456
const SKIP = new Set([48, 58, 138, ...(process.env.TELEGRAM_NEWS_SKIP || '').split(',').map(Number).filter(Boolean)]);
const CHECK_EVERY_MS = 5 * 60 * 1000;
// Leave very fresh posts for the next check: an album may still be uploading,
// and typos tend to be fixed in the first minute.
const SETTLE_MS = Number(process.env.TELEGRAM_SETTLE_MS || 60 * 1000);
const MAX_PAGES = 200;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'telegram-news.json');
const STATE_KEY = 'telegram-news';
const MEDIA_DIR = path.join(DATA_DIR, 'telegram-media');

const status = { enabled: ENABLED, channel: ENABLED ? CHANNEL : '', lastCheck: null, lastId: 0, lastError: '', video: telegramVideo.status };
// Raise this to re-read the whole channel once when copies need new details.
const STATE_VERSION = 2;

/* ---------- reading the preview page ---------- */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] === '#') {
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch (err) { return all; }
    }
    return ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : all;
  });
}

function htmlToText(html) {
  return decode(html
    .replace(/\r?\n/g, ' ')
    // A named link ("Watch here") would lose its address as plain text.
    .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (all, href, inner) => {
      const label = inner.replace(/<[^>]+>/g, '');
      const plain = /^[#@]/.test(label.trim()) || /^(\?|tg:|mailto:|tel:)/.test(href) || /(https?:\/\/|\w\.\w{2,})/.test(label);
      return plain ? label : `${label} (${href})`;
    })
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|blockquote|pre)>/g, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// News needs a title; Telegram posts don't have one, so the first line is it.
function splitTitle(text) {
  const nl = text.indexOf('\n');
  const first = (nl === -1 ? text : text.slice(0, nl)).trim();
  const rest = nl === -1 ? '' : text.slice(nl + 1).trim();
  if ([...first].length <= 160) return { title: first, body: rest };
  // A whole paragraph on one line: use its first sentence.
  const stop = first.search(/[။!?](\s|$)/);
  if (stop > 0 && stop < 160) {
    return { title: first.slice(0, stop + 1), body: [first.slice(stop + 1).trim(), rest].filter(Boolean).join('\n\n') };
  }
  const cut = [...first].slice(0, 120).join('');
  return { title: cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : cut.length) + '…', body: text };
}

const MEDIA_RE = /tgme_widget_message_(photo_wrap|video_thumb|roundvideo_thumb)\b[^>]*?background-image:\s*url\((?:'|&#39;|&quot;)?(.*?)(?:'|&#39;|&quot;)?\)/g;

function parsePage(html) {
  const starts = [...html.matchAll(/<div class="(tgme_widget_message [^"]*)"[^>]*\bdata-post="[^"/]+\/(\d+)"/g)];
  const posts = starts.map((m, i) => {
    const chunk = html.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : html.length);
    const id = Number(m[2]);
    // An album is one post here but uses several Telegram ids.
    const albumIds = [...chunk.matchAll(/href="[^"]*\/(\d+)\?single"/g)].map((x) => Number(x[1]));
    const textAt = chunk.match(/<div class="tgme_widget_message_text js-message_text[^"]*"[^>]*>/);
    let text = '';
    if (textAt) {
      const rest = chunk.slice(textAt.index);
      text = htmlToText(rest.slice(0, rest.indexOf('</div>')));
    }
    const found = [...chunk.matchAll(MEDIA_RE)];
    const media = found.map((x, n) => {
      const item = { kind: x[1] === 'photo_wrap' ? 'photo' : 'video', url: decode(x[2]) };
      if (item.kind === 'video') {
        const after = chunk.slice(x.index, n + 1 < found.length ? found[n + 1].index : undefined);
        const link = [...chunk.slice(0, x.index).matchAll(/href="[^"]*\/(\d+)(?:\?single)?"/g)].pop();
        const [m, s] = ((after.match(/message_video_duration[^>]*>(\d+:\d+)</) || [])[1] || '0:0').split(':').map(Number);
        const src = (after.match(/<video\b[^>]*\bsrc="([^"]+)"/) || [])[1];
        // Large videos come without an address ("Media is too big").
        Object.assign(item, { mid: link ? Number(link[1]) : id, secs: m * 60 + s, src: src ? decode(src) : '' });
      }
      return item;
    });
    const date = (chunk.match(/<time datetime="([^"]+)"/) || [])[1];
    return {
      id,
      last: Math.max(id, ...albumIds),
      service: /\bservice_message\b/.test(m[1]),
      text,
      media,
      date: date && !isNaN(new Date(date)) ? new Date(date).toISOString() : '',
    };
  });
  const more = (html.match(/<a\b[^>]*\btme_messages_more\b[^>]*\bdata-before="(\d+)"/) || [])[1];
  return { posts, before: more ? Number(more) : 0 };
}

async function get(url) {
  const res = await telegramFetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZenithNews/1.0; +https://zenithwbf.com)' },
  });
  if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
  return res;
}

async function fetchPage(before) {
  const page = parsePage(await (await get(`${BASE}/s/${CHANNEL}${before ? `?before=${before}` : ''}`)).text());
  page.posts.forEach((p) => rememberUrls(p));
  return page;
}

/* ---------- turning posts into news ---------- */

// Service notices ("channel photo updated") and polls have nothing to show.
function toNews(p) {
  if (p.service || SKIP.has(p.id) || (!p.text && !p.media.length) || !p.date) return null;
  const { title, body } = splitTitle(p.text);
  const kinds = p.media.map((m) => m.kind);
  const youtube = !kinds.length && (p.text.match(/https?:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:live\/|watch\?v=|shorts\/|embed\/))([\w-]{6,15})/) || [])[1];
  const news = {
    title: title || 'Zenith - WBF Tournament',
    body,
    link: `https://t.me/${CHANNEL}/${p.id}`,
    media: youtube ? `https://www.youtube.com/watch?v=${youtube}` : '',
    mediaType: youtube ? 'video' : (kinds.length ? 'image' : ''),
    createdAt: p.date,
    tg: { id: p.id, last: p.last, media: kinds },
  };
  // m = its own Telegram message number, s = seconds, open = small enough to
  // be on the public page. One entry per media item, null for photos.
  if (kinds.includes('video')) {
    news.tg.video = p.media.map((m) => (m.kind === 'video' ? { m: m.mid, s: m.secs, open: !!m.src } : null));
  }
  news.tg.hash = crypto.createHash('sha1').update(JSON.stringify([news.title, news.body, kinds, news.tg.video])).digest('hex').slice(0, 12);
  return news;
}

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return s.channel === CHANNEL ? s : { channel: CHANNEL, lastId: 0, v: STATE_VERSION };
  } catch (e) {
    return { channel: CHANNEL, lastId: 0, v: STATE_VERSION };
  }
}
function writeState(state) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8');
  return sync(STATE_KEY, state);
}

async function check() {
  // If the saved copy couldn't be read from Google Sheets on boot, the local
  // files are empty. Importing now would overwrite the real saved news, so
  // try the restore again first and do nothing until it works.
  for (const [key, file] of [['news', newsDb.DB_FILE], [STATE_KEY, STATE_FILE]]) {
    if (sheetsStore.loadFailed(key)) await hydrate(key, file);
    if (sheetsStore.loadFailed(key)) throw new Error(`saved "${key}" data could not be restored; import is paused`);
  }

  const state = readState();
  const reread = state.v !== STATE_VERSION;
  const found = [];
  let before = 0;
  for (let n = 0; n < MAX_PAGES; n++) {
    const page = await fetchPage(before);
    if (!page.posts.length) {
      if (n === 0) throw new Error('no posts found on the channel page');
      break;
    }
    found.push(...page.posts);
    const oldest = Math.min(...page.posts.map((p) => p.id));
    if ((!reread && oldest <= state.lastId) || !page.before || (before && page.before >= before)) break;
    before = page.before;
    await new Promise((r) => setTimeout(r, 500));
  }

  const settled = found.filter((p) => !p.date || Date.now() - new Date(p.date).getTime() >= SETTLE_MS);
  // Stop at the oldest post that is still settling, so it isn't skipped.
  const waiting = found.filter((p) => !settled.includes(p)).map((p) => p.id);
  const limit = waiting.length ? Math.min(...waiting) : Infinity;
  const ready = settled.filter((p) => p.id < limit).sort((a, b) => a.id - b.id);

  const fresh = ready.filter((p) => p.id > state.lastId).map(toNews).filter(Boolean);
  const known = ready.filter((p) => p.id <= state.lastId).map(toNews).filter(Boolean);
  const result = newsDb.importTelegram(fresh, known);
  const lastId = Math.max(state.lastId, ...ready.map((p) => p.last));
  if (lastId > state.lastId || reread) await writeState({ channel: CHANNEL, lastId, v: STATE_VERSION });

  status.lastId = lastId;
  if (result.added || result.updated) console.log(`[telegram news] ${result.added} added, ${result.updated} updated (last post ${lastId})`);
  return result;
}

let running = null;
function checkNow() {
  if (!ENABLED) return Promise.resolve(null);
  if (!running) {
    running = check()
      .then((r) => { status.lastError = ''; return r; })
      .catch((e) => { status.lastError = e.message; console.error('[telegram news] check failed:', e.message); return null; })
      .finally(() => { status.lastCheck = new Date().toISOString(); running = null; });
  }
  return running;
}

function start() {
  if (!ENABLED) return;
  telegramVideo.connect(CHANNEL);
  // The network can be unready for a moment right after a restart.
  checkNow().then(() => { if (status.lastError) setTimeout(checkNow, 20 * 1000).unref(); });
  setInterval(checkNow, CHECK_EVERY_MS).unref();
}

/* ---------- pictures ---------- */

// Telegram's picture addresses expire, so they are only kept in memory.
const urls = new Map(); // post id -> { at, list }
const URL_TTL_MS = 30 * 60 * 1000;
function rememberUrls(p) {
  if (p.media.length) urls.set(p.id, { at: Date.now(), list: p.media.map((m) => m.url), src: p.media.map((m) => m.src || '') });
}

const pageLoads = new Map();
async function urlsFor(tg, field = 'list') {
  const known = urls.get(tg.id);
  if (known && Date.now() - known.at < URL_TTL_MS) return known[field];
  // One preview page covers ~20 posts, so neighbours asking at the same
  // moment share a single request.
  const before = Math.ceil((tg.last + 1) / 10) * 10 + 1;
  if (!pageLoads.has(before)) pageLoads.set(before, fetchPage(before).finally(() => pageLoads.delete(before)));
  await pageLoads.get(before);
  const now = urls.get(tg.id);
  return now && Date.now() - now.at < URL_TTL_MS ? now[field] : [];
}

function allowedImage(url) {
  try {
    const u = new URL(url);
    if (process.env.TELEGRAM_BASE_URL && url.startsWith(BASE + '/')) return true;
    return u.protocol === 'https:' && /(^|\.)(telesco\.pe|cdn-telegram\.org|telegram-cdn\.org|telegram\.org)$/.test(u.hostname);
  } catch (e) {
    return false;
  }
}

function imageType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return '';
}

const downloads = new Map();
async function download(tg, i, file) {
  let url = (await urlsFor(tg))[i];
  if (!url || !allowedImage(url)) return null;
  let res;
  try {
    res = await get(url);
  } catch (e) {
    urls.delete(tg.id); // address expired early: look it up once more
    url = (await urlsFor(tg))[i];
    if (!url || !allowedImage(url)) return null;
    res = await get(url);
  }
  if (Number(res.headers.get('content-length')) > MAX_IMAGE_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES || !imageType(buf)) return null;
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}

// Returns { buf, type }, or null when the picture can't be had.
async function getMedia(tg, index) {
  const i = Number(index) || 0;
  if (!ENABLED || !Number.isInteger(i) || i < 0 || i >= tg.media.length) return null;
  const file = path.join(MEDIA_DIR, `${CHANNEL}-${Number(tg.id)}-${i}`);
  let buf = null;
  try { buf = fs.readFileSync(file); } catch (e) { /* not cached yet */ }
  if (!buf) {
    if (!downloads.has(file)) downloads.set(file, download(tg, i, file).finally(() => downloads.delete(file)));
    buf = await downloads.get(file).catch((e) => { console.error(`[telegram news] picture ${tg.id}/${i}:`, e.message); return null; });
  }
  return buf ? { buf, type: imageType(buf) } : null;
}

/* ---------- videos ---------- */

const playable = (tg, i) => !!(ENABLED && tg.video && tg.video[i] && (tg.video[i].open || telegramVideo.largeReady()));

// Streams one video; false when it can't be played here.
async function sendVideo(tg, index, req, res) {
  const i = Number(index) || 0;
  if (!playable(tg, i)) return false;
  const { m, open } = tg.video[i];
  const v = { id: m };
  if (open) {
    v.resolve = async (fresh) => {
      if (fresh) urls.delete(tg.id);
      const url = (await urlsFor(tg, 'src'))[i];
      return url && allowedImage(url) ? url : '';
    };
  }
  await telegramVideo.send(v, req, res);
  return true;
}

const ready = ENABLED ? hydrate(STATE_KEY, STATE_FILE) : Promise.resolve();

module.exports = { start, checkNow, getMedia, playable, sendVideo, parsePage, toNews, status, ready };
