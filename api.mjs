/**
 * /api/*
 *   Public (GET only):  /api/media/:id
 *   Admin (cookie login): /api/admin/...
 */
import { json, HttpError, SLUG_RE, slugify, today, safeUrl, plainText, SEC_HEADERS } from '../../lib/util.mjs';
import * as auth from '../../lib/auth.mjs';
import * as db from '../../lib/store.mjs';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_IMG = 4 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async (req, context) => {
  try {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    return await route(req, context, parts);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, NO_STORE);
    console.error(e);
    // Only a logged-in admin sees the technical reason; visitors just get a generic message.
    const detail = auth.isAdmin(req) ? `: ${e?.message || e}` : '';
    return json({ error: 'Server error' + detail }, 500, NO_STORE);
  }
};

export const config = { path: '/api/*' };

async function route(req, context, parts) {
  // ---------- public: images ----------
  if (parts[0] === 'media') {
    if (parts.length !== 2) return json({ error: 'Not found' }, 404);
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Read only' }, 405, { Allow: 'GET, HEAD' });
    const m = await db.getMedia(parts[1]);
    if (!m) return json({ error: 'Not found' }, 404);
    return new Response(m.data, {
      headers: {
        'Content-Type': m.type || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
      },
    });
  }

  if (parts[0] !== 'admin') return json({ error: 'Not found' }, 404);
  const [, resource, id] = parts;

  // ---------- admin: login / logout ----------
  if (resource === 'login' && req.method === 'POST') return login(req, context);
  if (resource === 'logout' && req.method === 'POST') {
    return json({ ok: true }, 200, { ...NO_STORE, 'Set-Cookie': auth.sessionCookie('', true) });
  }

  // ---------- everything below needs an admin session ----------
  if (!auth.isAdmin(req)) return json({ error: 'Unauthorized' }, 401, NO_STORE);

  if (resource === 'session') return json({ ok: true }, 200, NO_STORE);

  if (resource === 'posts') {
    if (!id && req.method === 'GET') return json(await db.postsMeta({ publishedOnly: false }), 200, NO_STORE);
    if (id && req.method === 'GET') {
      const p = await db.getPost(id);
      return p ? json(p, 200, NO_STORE) : json({ error: 'Not found' }, 404, NO_STORE);
    }
    if (id && req.method === 'PUT') return savePost(req, id);
    if (id && req.method === 'DELETE') {
      if (!SLUG_RE.test(id)) throw new HttpError(400, 'Bad slug');
      await db.deletePost(id);
      return json({ ok: true }, 200, NO_STORE);
    }
  }

  if (resource === 'authors') {
    if (!id && req.method === 'GET') return json(await db.getAuthors(), 200, NO_STORE);
    if (id && req.method === 'PUT') {
      if (!SLUG_RE.test(id) && id !== '_new') throw new HttpError(400, 'Bad id');
      const a = cleanAuthor(await body(req), id);
      return json(await db.saveAuthor(a), 200, NO_STORE);
    }
    if (id && req.method === 'DELETE') {
      await db.deleteAuthor(id);
      return json({ ok: true }, 200, NO_STORE);
    }
  }

  if (resource === 'media' && req.method === 'POST') return uploadMedia(req);

  if (resource === 'preview' && req.method === 'POST') {
    const { renderMarkdown } = await import('../../lib/render.mjs');
    const b = await body(req);
    return json({ html: await renderMarkdown(String(b.markdown || '').slice(0, 200000)) }, 200, NO_STORE);
  }

  return json({ error: 'Not found' }, 404, NO_STORE);
}

// ---------------------------------------------------------------------------------
const body = async (req) => {
  try { return await req.json(); } catch { throw new HttpError(400, 'Invalid JSON'); }
};

async function login(req, context) {
  if (!auth.hasCustomHeader(req)) throw new HttpError(400, 'Bad request');
  if (!auth.configured()) {
    throw new HttpError(503, 'Admin password is not set. Add ADMIN_PASSWORD in Netlify → Site configuration → Environment variables.');
  }
  const ip = req.headers.get('x-nf-client-connection-ip') || context?.ip || 'unknown';
  const key = 'meta/fail-' + auth.hash(ip).slice(0, 16);
  const rec = (await db.getRaw(key)) || { n: 0, t: 0 };
  const fresh = Date.now() - rec.t < 15 * 60 * 1000;
  if (fresh && rec.n >= 8) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');

  const { password } = await body(req);
  if (!auth.checkPassword(password)) {
    await sleep(700);
    await db.setRaw(key, { n: fresh ? rec.n + 1 : 1, t: Date.now() });
    throw new HttpError(401, 'Wrong password');
  }
  if (rec.n) await db.delRaw(key);
  return json({ ok: true }, 200, { ...NO_STORE, 'Set-Cookie': auth.sessionCookie(auth.makeToken()) });
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);

async function savePost(req, id) {
  const b = await body(req);

  // The author is typed in together with the post (name, photo, signature, bio…).
  // We create or update that author automatically, so posts by the same name share one profile.
  const author = b.authorInfo && typeof b.authorInfo === 'object' ? cleanAuthor(b.authorInfo, '_new') : null;
  const ids = author ? new Set([author.id]) : new Set((await db.getAuthors()).map((a) => a.id));
  const p = cleanPost({ ...b, author: author ? author.id : b.author }, ids);

  const isNew = id === '_new';
  if (!isNew && !SLUG_RE.test(id)) throw new HttpError(400, 'Bad slug');
  if ((isNew || p.slug !== id) && (await db.getPost(p.slug))) {
    throw new HttpError(409, `The URL "${p.slug}" is already used by another post.`);
  }
  if (author) await db.saveAuthor(author);
  const saved = await db.savePost(p, isNew ? null : id);
  return json({ ok: true, slug: saved.slug }, 200, NO_STORE);
}

function cleanPost(b, authorIds) {
  const title = str(b.title, 200);
  if (!title) throw new HttpError(400, 'Title is required');
  const slug = str(b.slug, 80).toLowerCase() || slugify(title) || 'post-' + Date.now().toString(36);
  if (!SLUG_RE.test(slug)) throw new HttpError(400, 'URL may only use a-z, 0-9 and dashes');
  const author = str(b.author, 80);
  if (!authorIds.has(author)) throw new HttpError(400, 'Choose an author');
  const markdown = String(b.markdown ?? '').slice(0, 200000);
  if (!markdown.trim()) throw new HttpError(400, 'Write something first');
  const plain = plainText(markdown);
  const tags = (Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(','))
    .map((t) => str(t, 30).toLowerCase()).filter(Boolean).slice(0, 10);
  return {
    slug,
    title,
    subtitle: str(b.subtitle, 300),
    excerpt: str(b.excerpt, 300) || plain.slice(0, 157).trim() + (plain.length > 157 ? '…' : ''),
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : today(),
    author,
    tags,
    cover: b.cover ? safeUrl(b.cover) : '',
    status: b.status === 'published' ? 'published' : 'draft',
    numbered: !!b.numbered,
    markdown,
  };
}

function cleanAuthor(b, id) {
  const name = str(b.name, 80);
  if (!name) throw new HttpError(400, 'Name is required');
  const finalId = id === '_new' ? str(b.id, 60).toLowerCase() || slugify(name) || 'a-' + auth.hash(name).slice(0, 8) : id;
  if (!SLUG_RE.test(finalId)) throw new HttpError(400, 'Author id may only use a-z, 0-9 and dashes');
  const links = (Array.isArray(b.links) ? b.links : []).slice(0, 8)
    .map((l) => ({ label: str(l?.label, 30), url: safeUrl(l?.url) }))
    .filter((l) => l.label && l.url);
  return {
    id: finalId,
    name,
    tagline: str(b.tagline, 120),
    bio: str(b.bio, 1500),
    location: str(b.location, 80),
    avatar: safeUrl(b.avatar) || '/img/author.svg',
    signature: safeUrl(b.signature),
    links,
  };
}

// ---- image upload: type is detected from the file's own bytes, never trusted from the client
function sniff(buf) {
  const u = new Uint8Array(buf.slice(0, 12));
  const ascii = (a, b) => String.fromCharCode(...u.slice(a, b));
  if (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
  if (u[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function uploadMedia(req) {
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) throw new HttpError(400, 'Empty file');
  if (buf.byteLength > MAX_IMG) throw new HttpError(413, 'Image is larger than 4 MB');
  const type = sniff(buf);
  if (!type) throw new HttpError(415, 'Only JPG, PNG, WebP or GIF images are allowed');
  const id = await db.saveMedia(buf, type);
  return json({ url: `/api/media/${id}` }, 200, NO_STORE);
}
