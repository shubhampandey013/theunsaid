/**
 * Data layer.
 *  - On Netlify: Netlify Blobs (free, persistent, no database to manage).
 *  - Locally (LOCAL_DEV=1 / no Netlify env): plain files in ./.local-data
 *
 * Keys:  authors/<id>  posts/<slug>  media/<id>  index/posts  index/authors
 * The index/* keys are small summaries so public pages need one read, not N.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { readingTime, HttpError } from './util.mjs';
import { SEED_AUTHOR, SEED_POSTS } from './seed.mjs';

let backend;
let seeded = false;

const useBlobs = () =>
  !process.env.LOCAL_DEV &&
  !!(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || globalThis.Netlify);

/** Netlify Blobs. The access token inside a store handle is short-lived, so we never keep a handle:
 *  every single operation gets a brand-new one, and a token/expiry error is retried once with
 *  another new handle. This makes "Token expired" impossible to get stuck on. */
async function blobsBackend() {
  const { getStore } = await import('@netlify/blobs');
  const fresh = () => getStore({ name: 'theunsaid', consistency: 'strong' });
  const isTokenError = (e) => /token|expired|decode/i.test(String(e?.message || e));
  const run = async (fn) => {
    try { return await fn(fresh()); }
    catch (e) {
      if (!isTokenError(e)) throw e;
      await new Promise((r) => setTimeout(r, 150));
      return fn(fresh());
    }
  };
  return {
    getJSON: (k) => run((s) => s.get(k, { type: 'json' })),
    setJSON: (k, v) => run((s) => s.setJSON(k, v)),
    getBin: (k) => run(async (s) => {
      const r = await s.getWithMetadata(k, { type: 'arrayBuffer' });
      return r ? { data: r.data, type: r.metadata?.type } : null;
    }),
    setBin: (k, data, type) => run((s) => s.set(k, data, { metadata: { type } })),
    del: (k) => run((s) => s.delete(k)),
    list: (prefix) => run(async (s) => (await s.list({ prefix })).blobs.map((b) => b.key)),
  };
}

/** Local files (only used when running `node dev.mjs` on your own computer). */
async function fileBackend() {
  const root = path.join(process.cwd(), '.local-data');
  await fs.mkdir(path.join(root, '_meta'), { recursive: true });
  const f = (k) => path.join(root, encodeURIComponent(k));
  const m = (k) => path.join(root, '_meta', encodeURIComponent(k));
  const read = async (p) => {
    try { return await fs.readFile(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  return {
    async getJSON(k) { const d = await read(f(k)); return d ? JSON.parse(d.toString()) : null; },
    async setJSON(k, v) { await fs.writeFile(f(k), JSON.stringify(v)); },
    async getBin(k) {
      const d = await read(f(k));
      return d ? { data: d, type: (await read(m(k)))?.toString() } : null;
    },
    async setBin(k, d, t) { await fs.writeFile(f(k), Buffer.from(d)); await fs.writeFile(m(k), t); },
    async del(k) { await fs.rm(f(k), { force: true }); await fs.rm(m(k), { force: true }); },
    async list(prefix) {
      return (await fs.readdir(root)).filter((n) => n !== '_meta').map(decodeURIComponent).filter((k) => k.startsWith(prefix));
    },
  };
}

const B = async () => (useBlobs() ? blobsBackend() : (backend ??= await fileBackend()));

// ---- generic helpers (used for login throttling) -----------------------------
export const getRaw = async (k) => (await B()).getJSON(k);
export const setRaw = async (k, v) => (await B()).setJSON(k, v);
export const delRaw = async (k) => (await B()).del(k);

// ---- indexes ------------------------------------------------------------------
async function rebuildPosts() {
  const b = await B();
  const keys = await b.list('posts/');
  const posts = (await Promise.all(keys.map((k) => b.getJSON(k))))
    .filter(Boolean)
    .map(({ markdown, html, ...meta }) => meta)
    .sort((x, y) => (x.date === y.date ? (x.slug < y.slug ? 1 : -1) : x.date < y.date ? 1 : -1));
  await b.setJSON('index/posts', posts);
  return posts;
}

async function rebuildAuthors() {
  const b = await B();
  const keys = await b.list('authors/');
  const authors = (await Promise.all(keys.map((k) => b.getJSON(k)))).filter(Boolean).sort((x, y) => x.name.localeCompare(y.name));
  await b.setJSON('index/authors', authors);
  return authors;
}

export async function ensureSeed() {
  if (seeded) return;
  const b = await B();
  if (!(await b.getJSON('meta/seeded'))) {
    const empty = !(await b.list('posts/')).length && !(await b.list('authors/')).length;
    if (empty) {
      await b.setJSON(`authors/${SEED_AUTHOR.id}`, SEED_AUTHOR);
      await rebuildAuthors();
      for (const p of SEED_POSTS) await savePost(p, null, true);
      await rebuildPosts();
    }
    await b.setJSON('meta/seeded', { at: Date.now() });
  }
  seeded = true;
}

// ---- posts ----------------------------------------------------------------------
export async function postsMeta({ publishedOnly = true } = {}) {
  await ensureSeed();
  const b = await B();
  const all = (await b.getJSON('index/posts')) ?? (await rebuildPosts());
  return publishedOnly ? all.filter((p) => p.status === 'published') : all;
}

export async function getPost(slug) {
  await ensureSeed();
  return (await B()).getJSON(`posts/${slug}`);
}

export async function savePost(p, originalSlug, skipIndex = false) {
  const b = await B();
  const { renderMarkdown } = await import('./render.mjs');
  const existing = originalSlug ? await b.getJSON(`posts/${originalSlug}`) : null;
  const now = new Date().toISOString();
  const record = {
    ...p,
    html: await renderMarkdown(p.markdown),
    readingTime: readingTime(p.markdown),
    created: existing?.created ?? now,
    updated: now,
  };
  await b.setJSON(`posts/${p.slug}`, record);
  if (originalSlug && originalSlug !== p.slug) await b.del(`posts/${originalSlug}`);
  if (!skipIndex) await rebuildPosts();
  return record;
}

export async function deletePost(slug) {
  const b = await B();
  await b.del(`posts/${slug}`);
  await rebuildPosts();
}

// ---- authors ----------------------------------------------------------------------
export async function getAuthors() {
  await ensureSeed();
  const b = await B();
  return (await b.getJSON('index/authors')) ?? (await rebuildAuthors());
}

export async function getAuthor(id) {
  return (await getAuthors()).find((a) => a.id === id) || null;
}

export async function saveAuthor(a) {
  const b = await B();
  await b.setJSON(`authors/${a.id}`, a);
  await rebuildAuthors();
  return a;
}

export async function deleteAuthor(id) {
  const posts = await postsMeta({ publishedOnly: false });
  if (posts.some((p) => p.author === id)) {
    throw new HttpError(409, 'This author still has posts. Reassign or delete them first.');
  }
  const authors = await getAuthors();
  if (authors.length <= 1) throw new HttpError(409, 'Keep at least one author.');
  const b = await B();
  await b.del(`authors/${id}`);
  await rebuildAuthors();
}

// ---- media (author photos, cover images, images inside posts) ------------------------
const MEDIA_ID = /^[A-Za-z0-9_-]{6,30}$/;
export async function saveMedia(buf, type) {
  const id = crypto.randomBytes(9).toString('base64url');
  await (await B()).setBin(`media/${id}`, buf, type);
  return id;
}
export async function getMedia(id) {
  if (!MEDIA_ID.test(id)) return null;
  return (await B()).getBin(`media/${id}`);
}
