'use strict';
/* theunsaid admin: manage posts and authors without touching code or redeploying. */

const root = document.getElementById('root');
const state = { authors: [], tab: 'posts' };

// ---------------------------------------------------------------- helpers
async function call(method, url, body, rawBlob) {
  const opt = { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'theunsaid-admin' } };
  if (rawBlob) { opt.body = rawBlob; opt.headers['Content-Type'] = rawBlob.type || 'application/octet-stream'; }
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(url, opt);
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) { const e = new Error(data?.error || res.statusText); e.status = res.status; throw e; }
  return data;
}

function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = !!v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach((c) => c != null && c !== false && n.append(c));
  return n;
}

let toastTimer;
function toast(msg, bad = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), 3200);
}

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const todayStr = () => new Date().toISOString().slice(0, 10);

function field(label, input, hint) {
  return h('div', {}, h('label', { text: label }), input, hint ? h('div', { class: 'hint', text: hint }) : null);
}

/** Resize in the browser so uploads stay small and fast. */
async function prepImage(file, { max = 1600, square = false, signature = false } = {}) {
  if (signature) return prepSignature(file);
  if (file.type === 'image/gif') {
    if (file.size > 4 * 1024 * 1024) throw new Error('GIF is larger than 4 MB');
    return file;
  }
  const bmp = await createImageBitmap(file);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86));
  if (!blob) throw new Error('Could not process this image');
  return blob;
}

/** Signature: dark ink on white (or transparent) becomes soft light ink on a transparent PNG,
 *  cropped tight around the ink and kept small, so it never grows and shows on the dark site. */
async function prepSignature(file) {
  const bmp = await createImageBitmap(file);
  const s0 = Math.min(1, 1000 / bmp.width);
  const w = Math.max(1, Math.round(bmp.width * s0));
  const hh = Math.max(1, Math.round(bmp.height * s0));
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, hh);
  const img = ctx.getImageData(0, 0, w, hh); const d = img.data;
  let hasAlpha = false;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { hasAlpha = true; break; }
  let x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let a = hasAlpha ? d[i + 3] : 255 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      if (!hasAlpha) a = Math.max(0, Math.min(255, (a - 40) * 1.6));
      d[i] = 226; d[i + 1] = 218; d[i + 2] = 200; d[i + 3] = a;
      if (a > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < x0 || y1 < y0) throw new Error('No signature found in this image');
  ctx.putImageData(img, 0, 0);
  const pad = 6;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(hh - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const k = Math.min(1, 360 / cw, 110 / ch);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(cw * k)); out.height = Math.max(1, Math.round(ch * k));
  out.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
  const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not process this signature');
  return blob;
}

function pickImage(opts) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif' });
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      try {
        toast('Uploading image…');
        const blob = await prepImage(f, opts);
        const r = await call('POST', '/api/admin/media', undefined, blob);
        toast('Image uploaded');
        resolve(r.url);
      } catch (e) { toast(e.message, true); resolve(null); }
    });
    inp.click();
  });
}

// ---------------------------------------------------------------- shell
function shell(content) {
  const tab = (id, label) => h('button', { class: 'tab' + (state.tab === id ? ' on' : ''), text: label, onclick: () => { state.tab = id; id === 'posts' ? viewPosts() : viewAuthors(); } });
  root.replaceChildren(h('div', { class: 'wrap' },
    h('div', { class: 'top' },
      h('span', { class: 'logo', text: 'theunsaid · admin' }),
      tab('posts', 'Posts'), tab('authors', 'Authors'),
      h('a', { href: '/', target: '_blank', text: 'View site ↗' }),
      h('button', { class: 'link', text: 'Log out', onclick: async () => { await call('POST', '/api/admin/logout').catch(() => {}); viewLogin(); } })),
    content));
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- login
function viewLogin(msg = '') {
  const err = h('div', { class: 'err', text: msg });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Admin password', autofocus: true });
  const go = async () => {
    err.textContent = '';
    try { await call('POST', '/api/admin/login', { password: pw.value }); await boot(); }
    catch (e) { err.textContent = e.message; pw.select(); }
  };
  pw.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  root.replaceChildren(h('div', { class: 'login' }, h('h1', { text: 'theunsaid' }),
    h('div', { class: 'form' }, pw, err, h('button', { class: 'btn primary', text: 'Log in', onclick: go }))));
  pw.focus();
}

// ---------------------------------------------------------------- posts list
async function viewPosts() {
  state.tab = 'posts';
  const [posts, authors] = await Promise.all([call('GET', '/api/admin/posts'), call('GET', '/api/admin/authors')]);
  state.authors = authors;
  const name = (id) => authors.find((a) => a.id === id)?.name || id;

  const rows = posts.map((p) => h('div', { class: 'row' },
    h('div', {},
      h('div', { class: 't' }, p.title, h('span', { class: 'badge ' + (p.status === 'published' ? 'pub' : 'draft'), text: p.status })),
      h('div', { class: 's', text: `${p.date} · ${name(p.author)} · /post/${p.slug}` })),
    h('div', { class: 'acts' },
      p.status === 'published' ? h('a', { class: 'btn small', href: `/post/${p.slug}`, target: '_blank', text: 'View' }) : null,
      h('button', { class: 'btn small', text: 'Edit', onclick: () => viewPostEditor(p.slug) }),
      h('button', { class: 'btn small danger', text: 'Delete', onclick: async () => {
        if (!confirm(`Delete "${p.title}" permanently?`)) return;
        try { await call('DELETE', `/api/admin/posts/${p.slug}`); toast('Post deleted'); viewPosts(); } catch (e) { toast(e.message, true); }
      } }))));

  shell(h('div', {},
    h('div', { class: 'bar' }, h('h1', { text: 'Posts' }), h('button', { class: 'btn primary', text: '+ New post', onclick: () => viewPostEditor(null) })),
    rows.length ? h('div', { class: 'list' }, rows) : h('p', { text: 'No posts yet. Click “New post”.' })));
}

// ---------------------------------------------------------------- author fields (used by post editor and Authors tab)
function authorFields(cur, withSaved) {
  let avatar = cur.avatar || '/img/author.svg';
  let signature = cur.signature || '';
  let curId = cur.id || '';
  let curName = cur.name || '';

  const name = h('input', { type: 'text', value: cur.name || '', maxlength: 80, placeholder: "Write the author's name" });
  const tagline = h('input', { type: 'text', value: cur.tagline || '', maxlength: 120, placeholder: 'Writer · Poet · …' });
  const loc = h('input', { type: 'text', value: cur.location || '', maxlength: 80 });
  const bio = h('textarea', { rows: 4, maxlength: 1500 }); bio.value = cur.bio || '';
  const links = h('textarea', { rows: 3, placeholder: 'Instagram | https://instagram.com/you\nEmail | mailto:you@example.com' });
  const fmtLinks = (l) => (l || []).map((x) => `${x.label} | ${x.url}`).join('\n');
  links.value = fmtLinks(cur.links);

  const avImg = h('img', { class: 'av', alt: '', src: avatar });
  const sigImg = h('img', { class: 'sig', alt: '', src: signature || undefined });
  sigImg.hidden = !signature;

  const fill = (a) => {
    curId = a.id || ''; curName = a.name || '';
    name.value = a.name || ''; tagline.value = a.tagline || ''; loc.value = a.location || ''; bio.value = a.bio || '';
    links.value = fmtLinks(a.links);
    avatar = a.avatar || '/img/author.svg'; avImg.src = avatar;
    signature = a.signature || ''; sigImg.hidden = !signature; if (signature) sigImg.src = signature;
  };

  let saved = null;
  if (withSaved && state.authors.length) {
    const sel = h('select', {}, h('option', { value: '', text: '— or pick a saved author —' }), state.authors.map((a) => h('option', { value: a.id, text: a.name })));
    sel.addEventListener('change', () => { const a = state.authors.find((x) => x.id === sel.value); if (a) fill(a); });
    saved = h('div', {}, sel);
  }

  const node = h('div', { class: 'authorbox' },
    saved,
    field('Author name', name),
    h('div', { class: 'cols' },
      h('div', {}, h('label', { text: 'Author photo' }), h('div', { class: 'photo' }, avImg,
        h('button', { class: 'btn small', type: 'button', text: 'Upload photo', onclick: async () => { const u = await pickImage({ max: 512, square: true }); if (u) { avatar = u; avImg.src = u; } } }),
        h('button', { class: 'btn small', type: 'button', text: 'Remove', onclick: () => { avatar = '/img/author.svg'; avImg.src = avatar; } }))),
      h('div', {}, h('label', { text: 'Signature (PNG, optional)' }), h('div', { class: 'photo' }, sigImg,
        h('button', { class: 'btn small', type: 'button', text: 'Upload signature', onclick: async () => { const u = await pickImage({ signature: true }); if (u) { signature = u; sigImg.src = u; sigImg.hidden = false; } } }),
        h('button', { class: 'btn small', type: 'button', text: 'Remove', onclick: () => { signature = ''; sigImg.hidden = true; } })),
        h('div', { class: 'hint', text: 'Sign on white paper and photograph it, or use a transparent PNG. It is turned light automatically so it shows on the dark page.' }))),
    h('details', { open: !!(cur.bio || cur.tagline || cur.location || (cur.links || []).length) },
      h('summary', { text: 'More details (tagline, location, bio, links)' }),
      h('div', { class: 'form' }, field('Tagline', tagline, 'One line under the name'), field('Location', loc), field('About / bio', bio), field('Links', links, 'One per line:  Label | https://link'))));

  const get = () => ({
    id: curId && name.value.trim() === curName ? curId : undefined, // same name keeps the same author profile
    name: name.value, tagline: tagline.value, location: loc.value, bio: bio.value, avatar, signature,
    links: links.value.split('\n').map((l) => l.split('|')).filter((p) => p.length >= 2)
      .map((p) => ({ label: p[0].trim(), url: p.slice(1).join('|').trim() })),
  });
  return { node, get };
}

// ---------------------------------------------------------------- post editor
async function viewPostEditor(slug) {
  if (!state.authors.length) state.authors = await call('GET', '/api/admin/authors');
  const p = slug ? await call('GET', `/api/admin/posts/${slug}`) : { status: 'draft', date: todayStr(), numbered: false, tags: [], markdown: '' };
  const cur = state.authors.find((a) => a.id === p.author) || {};
  const af = authorFields(cur, true);
  let slugTouched = !!slug;
  let cover = p.cover || '';

  const title = h('input', { type: 'text', value: p.title || '', maxlength: 200, placeholder: 'A title worth stopping for' });
  const subtitle = h('input', { type: 'text', value: p.subtitle || '', maxlength: 300, placeholder: 'Optional subtitle shown under the title' });
  const slugIn = h('input', { type: 'text', value: p.slug || '', maxlength: 80, placeholder: 'auto-from-title' });
  const urlHint = h('div', { class: 'hint' });
  const syncHint = () => (urlHint.textContent = `Page address: /post/${slugIn.value || '…'}`);
  title.addEventListener('input', () => { if (!slugTouched) { slugIn.value = slugify(title.value); syncHint(); } });
  slugIn.addEventListener('input', () => { slugTouched = true; slugIn.value = slugIn.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); syncHint(); });
  syncHint();

  const date = h('input', { type: 'date', value: p.date });
  const status = h('select', {}, h('option', { value: 'draft', text: 'Draft (hidden)' }), h('option', { value: 'published', text: 'Published (public)' }));
  status.value = p.status;
  const tags = h('input', { type: 'text', value: (p.tags || []).join(', '), placeholder: 'mind, time, memory' });
  const excerpt = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Short summary shown on Google and social media. Leave empty to auto-generate.' });
  excerpt.value = p.excerpt || '';
  const numbered = h('input', { type: 'checkbox', checked: p.numbered });

  const coverImg = h('img', { class: 'cv', alt: '', src: cover || undefined });
  coverImg.hidden = !cover;
  const coverBtns = h('div', {},
    h('button', { class: 'btn small', type: 'button', text: cover ? 'Change cover' : 'Upload cover image', onclick: async (e) => {
      const u = await pickImage({ max: 1600 });
      if (u) { cover = u; coverImg.src = u; coverImg.hidden = false; e.target.textContent = 'Change cover'; }
    } }),
    ' ',
    h('button', { class: 'btn small', type: 'button', text: 'Remove', onclick: () => { cover = ''; coverImg.hidden = true; } }));

  const md = h('textarea', { class: 'md', spellcheck: 'true' });
  md.value = p.markdown || '';
  const insert = (text) => { const s = md.selectionStart; md.setRangeText(text, s, md.selectionEnd, 'end'); md.focus(); };
  const wrap = (a, b = a, ph = 'text') => { const s = md.selectionStart, e = md.selectionEnd; md.setRangeText(a + (md.value.slice(s, e) || ph) + b, s, e, 'end'); md.focus(); };
  const tool = (label, fn) => h('button', { class: 'btn small', type: 'button', text: label, onclick: fn });
  const preview = h('div', { class: 'preview' });
  preview.hidden = true;

  const tools = h('div', { class: 'tools' },
    tool('Heading', () => insert('\n\n## Heading\n\n')),
    tool('Bold', () => wrap('**')),
    tool('Italic', () => wrap('*')),
    tool('Quote', () => insert('\n\n> Quote text\n\n')),
    tool('List', () => insert('\n\n- one\n- two\n- three\n\n')),
    tool('Link', () => wrap('[', '](https://)', 'link text')),
    tool('Image', async () => { const u = await pickImage({ max: 1600 }); if (u) insert(`\n\n![describe the image](${u})\n\n`); }),
    tool('Preview', async (e) => {
      if (!preview.hidden) { preview.hidden = true; md.hidden = false; e.target.textContent = 'Preview'; return; }
      try {
        const r = await call('POST', '/api/admin/preview', { markdown: md.value });
        preview.innerHTML = r.html; // server-rendered, raw HTML already escaped
        preview.hidden = false; md.hidden = true; e.target.textContent = 'Edit';
      } catch (err) { toast(err.message, true); }
    }));

  const save = async (btn) => {
    const info = af.get();
    if (!info.name.trim()) return toast("Write the author's name first", true);
    btn.disabled = true;
    try {
      const r = await call('PUT', `/api/admin/posts/${slug || '_new'}`, {
        title: title.value, subtitle: subtitle.value, slug: slugIn.value, author: p.author, authorInfo: info, date: date.value,
        status: status.value, tags: tags.value, excerpt: excerpt.value, cover, numbered: numbered.checked, markdown: md.value,
      });
      toast(status.value === 'published' ? 'Saved & published. Live in a few seconds.' : 'Saved as draft');
      slug = r.slug;
      viewPosts();
    } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
  };
  const saveBtn = h('button', { class: 'btn primary', text: 'Save', onclick: (e) => save(e.target) });
  md.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(saveBtn); } });

  shell(h('div', { class: 'form' },
    h('h1', { text: slug ? 'Edit post' : 'New post' }),
    field('Title', title),
    field('Subtitle', subtitle),
    h('fieldset', { class: 'authorbox-wrap' }, h('legend', { text: 'Author of this post' }), af.node),
    h('div', { class: 'cols' }, field('Date', date), field('Status', status)),
    h('div', {}, h('label', { text: 'Page address (URL)' }), slugIn, urlHint),
    field('Tags', tags, 'Comma separated. Used by search engines, not shown on the page.'),
    field('Search / social description', excerpt, 'About 150 characters works best on Google'),
    h('div', {}, h('label', { text: 'Cover image (optional)' }), h('div', { class: 'photo' }, coverImg, coverBtns)),
    h('label', { class: 'check' }, numbered, 'Number the section headings I, II, III…'),
    h('div', {}, h('label', { text: 'Article (Markdown)' }), tools, md, preview),
    h('div', { class: 'actions' }, saveBtn, h('button', { class: 'btn', text: 'Cancel', onclick: viewPosts }))));
}

// ---------------------------------------------------------------- authors
async function viewAuthors() {
  state.tab = 'authors';
  state.authors = await call('GET', '/api/admin/authors');
  const rows = state.authors.map((a) => h('div', { class: 'row' },
    h('div', { class: 'who' }, h('img', { src: a.avatar, alt: '' }), h('div', {}, h('div', { class: 't', text: a.name }), h('div', { class: 's', text: a.tagline || a.id }))),
    h('div', { class: 'acts' },
      h('button', { class: 'btn small', text: 'Edit', onclick: () => viewAuthorEditor(a.id) }),
      h('button', { class: 'btn small danger', text: 'Delete', onclick: async () => {
        if (!confirm(`Delete author "${a.name}"?`)) return;
        try { await call('DELETE', `/api/admin/authors/${a.id}`); toast('Author deleted'); viewAuthors(); } catch (e) { toast(e.message, true); }
      } }))));
  shell(h('div', {},
    h('div', { class: 'bar' }, h('h1', { text: 'Authors' }), h('button', { class: 'btn primary', text: '+ New author', onclick: () => viewAuthorEditor(null) })),
    h('div', { class: 'list' }, rows)));
}

function viewAuthorEditor(id) {
  const a = id ? state.authors.find((x) => x.id === id) : {};
  const af = authorFields(a || {}, false);
  const save = async (btn) => {
    const info = af.get();
    if (!info.name.trim()) return toast('Write the name first', true);
    btn.disabled = true;
    try { await call('PUT', `/api/admin/authors/${id || '_new'}`, info); toast('Author saved'); viewAuthors(); }
    catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
  };
  shell(h('div', { class: 'form' },
    h('h1', { text: id ? 'Edit author' : 'New author' }), af.node,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', text: 'Save author', onclick: (e) => save(e.target) }), h('button', { class: 'btn', text: 'Cancel', onclick: viewAuthors }))));
}

// ---------------------------------------------------------------- start
async function boot() {
  try { await call('GET', '/api/admin/session'); await viewPosts(); }
  catch (e) { if (e.status === 401) viewLogin(); else viewLogin(e.message); }
}
boot();
