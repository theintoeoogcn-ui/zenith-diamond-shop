const fs = require('fs');
const path = require('path');
const { hydrate, sync, syncSoon } = require('./persistentStore');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'news.json');
const SHEET_KEY = 'news';

const REACTION_TYPES = ['like', 'love', 'haha', 'wow', 'sad'];
function emptyReactions() {
  return { like: 0, love: 0, haha: 0, wow: 0, sad: 0 };
}

function ensureFile() {
  if (!fs.existsSync(path.dirname(DB_FILE))) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, '[]', 'utf8');
  }
}

function readAll() {
  ensureFile();
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    return [];
  }
}

// `soon` is for view counts and reactions — see syncSoon.
function writeAll(list, soon) {
  ensureFile();
  fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
  if (soon) syncSoon(SHEET_KEY, list); else sync(SHEET_KEY, list);
}

function generateId(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000);
}

// Old posts saved before multi-reactions/views existed only have a `likes`
// number and no `views` — fold those into the new shape the first time we
// touch a post so nothing gets lost.
function normalize(item) {
  if (!item.reactions) {
    item.reactions = emptyReactions();
    if (item.likes) item.reactions.like = item.likes;
  }
  delete item.likes;
  if (typeof item.views !== 'number') item.views = 0;
  if (item.scheduledAt === undefined) item.scheduledAt = '';
  return item;
}

// Uploaded photos are stored as base64 data URLs, which are enormous — a
// single 5MB upload becomes ~6.8MB of JSON. Inlining those in the feed
// response meant GET /api/news returned tens of megabytes once a few image
// posts existed: slow but survivable on desktop wifi, and a guaranteed
// timeout on mobile data (the client's catch then blanked the whole feed).
//
// So the list response carries no base64 at all. Each image is fetched
// separately from GET /api/news/:id/media, which lets the browser stream
// them in parallel, lazily, and cache them properly. Video "media" is just
// a short YouTube/Facebook URL, so that stays inline.
//
// Posts copied from Telegram (item.tg) don't hold their photos at all; the
// browser gets the list of media kinds and asks for each picture by number.
function stripHeavyMedia(item) {
  if (item.tg) {
    const kinds = item.tg.media || [];
    const own = typeof item.media === 'string' && item.media.startsWith('data:');
    return { ...item, media: own ? '' : item.media, hasImage: own || kinds.length > 0, tg: { media: kinds, video: item.tg.video || [] } };
  }
  if (typeof item.media === 'string' && item.media.startsWith('data:')) {
    return { ...item, media: '', hasImage: true };
  }
  return { ...item, hasImage: false };
}

// Public feed: hides posts scheduled for the future. Admin view (passcode
// verified) sees everything, including not-yet-published scheduled posts,
// so they can manage them ahead of time.
function listNews(includeScheduled) {
  const now = new Date().toISOString();
  let list = readAll().map(normalize);
  if (!includeScheduled) {
    list = list.filter((n) => !n.scheduledAt || n.scheduledAt <= now);
  }
  return list
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .map(stripHeavyMedia);
}

// Raw stored value for one post's media, used by the media endpoint. Returns
// the full data URL (or '' when the post has no stored image).
function getNewsMedia(id) {
  const item = readAll().find((n) => n.id === id);
  return item && typeof item.media === 'string' ? item.media : '';
}

// Where a copied Telegram post's pictures come from, or null when the post
// has none (or the admin replaced them).
function getNewsTelegram(id) {
  const item = readAll().find((n) => n.id === id);
  return item && item.tg && item.tg.media.length ? item.tg : null;
}

// The YouTube videos a post shows or links to.
const YOUTUBE_RE = /(?:youtu\.be\/|youtube\.com\/(?:live\/|watch\?v=|shorts\/|embed\/))([\w-]{6,15})/g;
function youtubeIds(n) {
  return [...[n.media, n.link, n.title, n.body].filter((s) => typeof s === 'string' && !s.startsWith('data:')).join('\n').matchAll(YOUTUBE_RE)].map((m) => m[1]);
}

// Adds posts copied from the Telegram channel, and refreshes copies whose
// original was edited there. A copy the admin has edited here is left alone.
function importTelegram(fresh, known) {
  const list = readAll();
  const byTg = new Map(list.filter((n) => n.tg).map((n) => [n.tg.id, n]));
  const byHand = list.filter((n) => !n.tg);
  const handVideos = new Set(byHand.flatMap(youtubeIds));
  let added = 0;
  let updated = 0;
  for (const post of fresh) {
    if (byTg.has(post.tg.id)) continue;
    // Already posted here by hand: the same video, or the same title that day.
    if (youtubeIds(post).some((v) => handVideos.has(v))) continue;
    const day = 24 * 60 * 60 * 1000;
    if (byHand.some((n) => n.title === post.title && Math.abs(new Date(n.createdAt) - new Date(post.createdAt)) < day)) continue;
    list.push({
      id: 'T-' + post.tg.id,
      ...post,
      isLive: false,
      scheduledAt: '',
      reactions: emptyReactions(),
      views: 0,
      comments: [],
    });
    added++;
  }
  for (const post of known) {
    const item = byTg.get(post.tg.id);
    if (!item || item.tg.hash === post.tg.hash) continue;
    if (item.tg.edited) {
      // Keep the admin's version, but let its video play.
      const had = JSON.stringify(item.tg.video);
      if (item.tg.media.length && had !== JSON.stringify(post.tg.video)) { item.tg.video = post.tg.video; updated++; }
      continue;
    }
    Object.assign(item, { title: post.title, body: post.body, media: post.media, mediaType: post.mediaType, tg: post.tg });
    updated++;
  }
  if (added || updated) writeAll(list);
  return { added, updated };
}

function createNews(data) {
  const list = readAll();
  const item = {
    id: generateId('N'),
    title: String(data.title || '').trim(),
    body: data.body ? String(data.body).trim() : '',
    link: data.link ? String(data.link).trim() : '',
    media: data.media ? String(data.media) : '', // image data URL, or a video URL (YouTube/Facebook/mp4)
    mediaType: data.mediaType === 'video' ? 'video' : (data.media ? 'image' : ''),
    isLive: !!data.isLive,
    // Optional future publish time (ISO string). Blank/omitted = publish now.
    scheduledAt: data.scheduledAt ? String(data.scheduledAt) : '',
    reactions: emptyReactions(),
    views: 0,
    comments: [],
    createdAt: new Date().toISOString(),
  };
  list.push(item);
  writeAll(list);
  return item;
}

function updateNews(id, patch) {
  const list = readAll();
  const idx = list.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  const clean = normalize({ ...list[idx] });
  if (patch.title !== undefined) clean.title = String(patch.title).trim();
  if (patch.body !== undefined) clean.body = String(patch.body).trim();
  if (patch.link !== undefined) clean.link = String(patch.link).trim();
  if (patch.media !== undefined) {
    clean.media = String(patch.media);
    clean.mediaType = patch.mediaType === 'video' ? 'video' : (clean.media ? 'image' : '');
    if (clean.tg) clean.tg = { ...clean.tg, media: [], video: [] };
  }
  if (clean.tg) clean.tg = { ...clean.tg, edited: true };
  if (patch.isLive !== undefined) clean.isLive = !!patch.isLive;
  if (patch.scheduledAt !== undefined) clean.scheduledAt = String(patch.scheduledAt || '');
  list[idx] = clean;
  writeAll(list);
  return stripHeavyMedia(clean);
}

function deleteNews(id) {
  const list = readAll();
  const next = list.filter((n) => n.id !== id);
  if (next.length === list.length) return false;
  writeAll(next);
  return true;
}

// Facebook-style reactions: a visitor can pick one of several reaction
// types (no account needed). `previousType` is whatever the browser
// remembers it picked last (via localStorage) so we can move the count
// from the old type to the new one, or clear it entirely if they tap the
// same reaction again to remove it.
function reactNews(id, { type, previousType }) {
  const list = readAll();
  const idx = list.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  const item = normalize(list[idx]);

  if (previousType && REACTION_TYPES.includes(previousType) && item.reactions[previousType] > 0) {
    item.reactions[previousType]--;
  }
  if (type && REACTION_TYPES.includes(type) && type !== previousType) {
    item.reactions[type] = (item.reactions[type] || 0) + 1;
  }

  list[idx] = item;
  writeAll(list, true);
  return item;
}

// Called once per visitor per post (frontend de-dupes via sessionStorage)
// to build a simple view count.
function viewNews(id) {
  const list = readAll();
  const idx = list.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  const item = normalize(list[idx]);
  item.views = (item.views || 0) + 1;
  list[idx] = item;
  writeAll(list, true);
  return item;
}

function addComment(id, { name, text }) {
  const list = readAll();
  const idx = list.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  const comment = {
    id: generateId('C'),
    name: String(name || 'Guest').trim().slice(0, 40) || 'Guest',
    text: String(text || '').trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  if (!comment.text) return null;
  list[idx].comments = list[idx].comments || [];
  list[idx].comments.push(comment);
  writeAll(list);
  return list[idx];
}

function deleteComment(id, commentId) {
  const list = readAll();
  const idx = list.findIndex((n) => n.id === id);
  if (idx === -1) return false;
  const before = (list[idx].comments || []).length;
  list[idx].comments = (list[idx].comments || []).filter((c) => c.id !== commentId);
  if (list[idx].comments.length === before) return false;
  writeAll(list);
  return true;
}

const ready = hydrate(SHEET_KEY, DB_FILE);

module.exports = {
  DB_FILE, getNewsTelegram, importTelegram,
  listNews, getNewsMedia, createNews, updateNews, deleteNews, reactNews, addComment, deleteComment, viewNews, ready, REACTION_TYPES,
};
