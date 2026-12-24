// Plays the Telegram channel's videos inside the website.
//
// Telegram's public page only hands out small videos (roughly under 15-20 MB).
// Anything larger is marked "Media is too big" there, and the ordinary Bot API
// refuses files over 20 MB too. Telegram's own client protocol (MTProto) has no
// such limit, and the shop's existing bot may use it once the server also has
// an app id: TELEGRAM_API_ID and TELEGRAM_API_HASH from https://my.telegram.org.
// Without those two settings only the small videos play here.
//
// Either way a video is read in 512 KB pieces. Pieces are kept on disk, so
// a popular video is fetched from Telegram once, not once per viewer, and
// jumping to the middle doesn't download everything before it.
const fs = require('fs');
const path = require('path');
const telegramFetch = require('./telegramFetch');

const API_ID = Number(process.env.TELEGRAM_API_ID) || 0;
const API_HASH = (process.env.TELEGRAM_API_HASH || '').trim();
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const CONFIGURED = !!(API_ID && API_HASH && BOT_TOKEN && !BOT_TOKEN.includes('ExampleToken'));

const CHUNK = 512 * 1024;
const AHEAD = 4; // pieces fetched in advance, so playback doesn't wait on each one
const CACHE_LIMIT = 700 * 1024 * 1024;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CACHE_DIR = path.join(DATA_DIR, 'telegram-video');

const status = { largeVideos: CONFIGURED ? 'connecting' : 'off', error: '' };

/* ---------- MTProto (large videos) ---------- */

let client = null;
let channelPeer = null;
let bigInt = null;
const messages = new Map(); // message id -> { at, media, size, type }

async function connect(channel) {
  if (!CONFIGURED) return;
  try {
    const { TelegramClient } = require('telegram');
    const { StringSession } = require('telegram/sessions');
    bigInt = require('big-integer');
    const c = new TelegramClient(new StringSession(''), API_ID, API_HASH, { connectionRetries: 5 });
    c.setLogLevel('error');
    await c.start({ botAuthToken: BOT_TOKEN });
    channelPeer = await c.getInputEntity(channel);
    client = c;
    status.largeVideos = 'on';
    status.error = '';
    console.log('[telegram video] connected, large videos can play');
  } catch (e) {
    status.largeVideos = 'error';
    status.error = e.errorMessage || e.message;
    console.error('[telegram video] could not connect:', status.error);
    // Telegram says how long to wait after too many logins.
    setTimeout(() => connect(channel), Math.max(10 * 60, Number(e.seconds) || 0) * 1000).unref();
  }
}

async function message(id, fresh) {
  const known = messages.get(id);
  if (known && !fresh && Date.now() - known.at < 30 * 60 * 1000) return known;
  const [msg] = await client.getMessages(channelPeer, { ids: [id] });
  const doc = msg && msg.media && msg.media.document;
  if (!doc) throw new Error('no video in that post');
  const found = { at: Date.now(), media: msg.media, size: Number(doc.size), type: doc.mimeType };
  messages.set(id, found);
  return found;
}

async function largeChunk(id, i, retried) {
  const m = await message(id, retried);
  try {
    for await (const part of client.iterDownload({ file: m.media, offset: bigInt(i * CHUNK), limit: 1, requestSize: CHUNK })) {
      return Buffer.from(part);
    }
    throw new Error('empty piece');
  } catch (e) {
    // The file's access key expires now and then; a fresh copy of the post has a new one.
    if (retried) throw e;
    return largeChunk(id, i, true);
  }
}

/* ---------- small videos, from the public page ---------- */

// `resolve(fresh)` gives the video's current address on Telegram's servers.
async function smallChunk(resolve, i, retried) {
  const url = await resolve(retried);
  if (!url) throw new Error('video address not found');
  const res = await telegramFetch(url, {
    headers: { Range: `bytes=${i * CHUNK}-${(i + 1) * CHUNK - 1}` },
    timeout: 30000,
  });
  if (res.status !== 206) {
    if (res.body) res.body.cancel().catch(() => {});
    if (!retried) return smallChunk(resolve, i, true);
    throw new Error(`Telegram answered ${res.status}`);
  }
  const size = Number((res.headers.get('content-range') || '').split('/')[1]) || 0;
  return { buf: Buffer.from(await res.arrayBuffer()), size, type: res.headers.get('content-type') };
}

/* ---------- shared piece cache ---------- */

const loading = new Map();
let cacheBytes = -1;

function prune() {
  const files = fs.readdirSync(CACHE_DIR).map((f) => {
    const st = fs.statSync(path.join(CACHE_DIR, f));
    return { f, size: st.size, at: st.mtimeMs };
  }).sort((a, b) => a.at - b.at);
  cacheBytes = files.reduce((n, x) => n + x.size, 0);
  for (const x of files) {
    if (cacheBytes <= CACHE_LIMIT * 0.8) break;
    fs.unlinkSync(path.join(CACHE_DIR, x.f));
    cacheBytes -= x.size;
  }
}

function save(file, buf) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(file + '.tmp', buf);
    fs.renameSync(file + '.tmp', file);
    if (cacheBytes < 0 || cacheBytes + buf.length > CACHE_LIMIT) prune();
    else cacheBytes += buf.length;
  } catch (e) {
    console.error('[telegram video] could not cache:', e.message); // plays anyway
  }
}

const sizes = new Map(); // message id -> { size, type }

async function piece(v, i) {
  const file = path.join(CACHE_DIR, `${v.id}-${i}`);
  try { return await fs.promises.readFile(file); } catch (e) { /* not cached */ }
  if (!loading.has(file)) {
    loading.set(file, (async () => {
      let buf;
      if (v.resolve) {
        const r = await smallChunk(v.resolve, i);
        buf = r.buf;
        if (r.size) sizes.set(v.id, { size: r.size, type: r.type });
      } else {
        buf = await largeChunk(v.id, i);
      }
      save(file, buf);
      return buf;
    })().finally(() => loading.delete(file)));
  }
  return loading.get(file);
}

function fetchAhead(v, from, last) {
  for (let i = from; i <= Math.min(last, from + AHEAD - 1); i++) {
    if (!fs.existsSync(path.join(CACHE_DIR, `${v.id}-${i}`))) piece(v, i).catch(() => {}); // the viewer's own request reports errors
  }
}

async function info(v) {
  if (!sizes.has(v.id)) {
    if (v.resolve) {
      const r = await smallChunk(v.resolve, 0);
      if (!r.size) throw new Error('unknown video size');
      sizes.set(v.id, { size: r.size, type: r.type });
      save(path.join(CACHE_DIR, `${v.id}-0`), r.buf);
    } else {
      const m = await message(v.id);
      sizes.set(v.id, { size: m.size, type: m.type });
    }
  }
  return sizes.get(v.id);
}

/* ---------- answering the browser ---------- */

// v: { id: Telegram message id, resolve?: finds the address of a small video }
async function send(v, req, res) {
  const { size, type } = await info(v);
  let start = 0;
  let end = size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.get('range') || '');
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end || start >= size) return res.status(416).set('Content-Range', `bytes */${size}`).end();
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.set({
    'Content-Type': /^video\//.test(type || '') ? type : 'video/mp4',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
  });
  if (req.method === 'HEAD') return res.end();

  let gone = false;
  res.on('close', () => { gone = true; });
  const last = Math.floor(end / CHUNK);
  for (let i = Math.floor(start / CHUNK); i <= last && !gone; i++) {
    fetchAhead(v, i + 1, last);
    const buf = await piece(v, i);
    if (gone) return undefined;
    const part = buf.subarray(Math.max(0, start - i * CHUNK), Math.min(buf.length, end - i * CHUNK + 1));
    // Wait for the viewer to catch up instead of filling the server's memory.
    if (!res.write(part)) await new Promise((r) => { res.once('drain', r); res.once('close', r); });
  }
  return res.end();
}

module.exports = { connect, send, status, CHUNK, largeReady: () => !!client };
