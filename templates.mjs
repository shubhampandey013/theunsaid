import { esc, fmtDate } from './util.mjs';

const abs = (base, u) => (!u ? '' : /^https?:\/\//.test(u) ? u : base + u);
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

export function layout({ base, path, title, description, type = 'website', image, schema, robots, body }) {
  const t = title ? `${title} | theunsaid` : 'theunsaid — words left unspoken';
  const url = base + path;
  const img = abs(base, image);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(t)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots || 'index, follow, max-image-preview:large'}">
<meta name="theme-color" content="#08080a">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" type="application/rss+xml" title="theunsaid" href="${base}/feed.xml">
<meta property="og:site_name" content="theunsaid">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title || 'theunsaid')}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}
<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title || 'theunsaid')}">
<meta name="twitter:description" content="${esc(description)}">
${img ? `<meta name="twitter:image" content="${esc(img)}">` : ''}
<link rel="stylesheet" href="/css/style.css">
${schema ? ld(schema) : ''}
</head>
<body>
<header class="site-header">
  <a href="/" class="brand">theunsaid</a>
  <span class="tag">words left unspoken</span>
</header>
<main>
${body}
</main>
<footer class="site-footer">
  <span>© ${new Date().getUTCFullYear()} theunsaid</span>
  <a href="/feed.xml">RSS</a>
</footer>
<script src="/js/site.js" defer></script>
</body>
</html>`;
}

const meta = (...parts) => `<div class="meta">${parts.filter(Boolean).map((p) => `<span>${esc(p)}</span>`).join('')}</div>`;

function authorDialog(a) {
  const links = (a.links || []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join('');
  return `<dialog class="author-dialog" id="author-${esc(a.id)}" aria-label="About ${esc(a.name)}">
  <form method="dialog"><button class="close" aria-label="Close">×</button></form>
  <div class="a-head">
    <img src="${esc(a.avatar)}" alt="${esc(a.name)}" width="64" height="64">
    <div><h2>${esc(a.name)}</h2><p>${esc(a.tagline)}</p></div>
  </div>
  ${a.bio ? `<p class="a-bio">${esc(a.bio)}</p>` : ''}
  ${a.location ? `<div class="a-loc">◦ ${esc(a.location)}</div>` : ''}
  ${links ? `<div class="a-links">${links}</div>` : ''}
  <a class="a-all" href="/author/${esc(a.id)}">All writing by ${esc(a.name)} →</a>
</dialog>`;
}

export function homePage({ base, posts, authors }) {
  const by = new Map(authors.map((a) => [a.id, a]));
  const items = posts.map((p) => {
    const a = by.get(p.author);
    return `<section class="post-card">
  ${meta(fmtDate(p.date), `${p.readingTime} min read`)}
  <h2><a href="/post/${esc(p.slug)}">${esc(p.title)}</a></h2>
  ${p.subtitle ? `<p class="card-sub">${esc(p.subtitle)}</p>` : `<p>${esc(p.excerpt)}</p>`}
  ${a ? `<div class="card-by"><img src="${esc(a.avatar)}" alt="" width="22" height="22"><span>${esc(a.name)}</span></div>` : ''}
</section>`;
  }).join('\n');

  const description = 'theunsaid — slow, honest essays on the thoughts we rarely say out loud.';
  return layout({
    base, path: '/', description,
    schema: { '@context': 'https://schema.org', '@type': 'Blog', name: 'theunsaid', url: base + '/', description },
    body: `<h1 class="visually-hidden">theunsaid</h1>${items || '<p class="state">Nothing written yet.</p>'}`,
  });
}

export function postPage({ base, post, author, prev, next }) {
  const url = `${base}/post/${post.slug}`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    dateModified: (post.updated || post.date).slice(0, 10),
    image: post.cover ? [abs(base, post.cover)] : undefined,
    keywords: post.tags.join(', ') || undefined,
    author: { '@type': 'Person', name: author.name, url: `${base}/author/${author.id}` },
    publisher: { '@type': 'Organization', name: 'theunsaid', url: base },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  };
  const body = `<article class="post">
  <h1>${esc(post.title)}</h1>
  ${post.subtitle ? `<p class="subtitle">${esc(post.subtitle)}</p>` : ''}
  <div class="byline-row">
    <a class="byline" href="/author/${esc(author.id)}" data-author="author-${esc(author.id)}" aria-label="About ${esc(author.name)}">
      <img src="${esc(author.avatar)}" alt="" width="36" height="36">
      <span class="who"><span class="name">${esc(author.name)}</span>
      <time class="meta" datetime="${esc(post.date)}">${esc(fmtDate(post.date))} · ${post.readingTime} min read</time></span>
    </a>
    <button class="share" type="button" data-share data-title="${esc(post.title)}">Share</button>
  </div>
  ${post.cover ? `<figure class="cover"><img src="${esc(post.cover)}" alt="" width="1200" height="630" fetchpriority="high"></figure>` : ''}
  <div class="prose${post.numbered ? ' numbered' : ''}">
${post.html}
  </div>
  ${post.tags.length ? `<ul class="tags">${post.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  <nav class="pager" aria-label="More posts">
    ${prev ? `<a class="prev" href="/post/${esc(prev.slug)}"><small>Previous</small>${esc(prev.title)}</a>` : '<span></span>'}
    ${next ? `<a class="next" href="/post/${esc(next.slug)}"><small>Next</small>${esc(next.title)}</a>` : '<span></span>'}
  </nav>
  <a class="back" href="/">← all writing</a>
</article>
${authorDialog(author)}`;
  return layout({ base, path: `/post/${post.slug}`, title: post.title, description: post.excerpt, type: 'article', image: post.cover, schema, body });
}

export function authorPage({ base, author, posts }) {
  const links = (author.links || []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join('');
  const list = posts.map((p) => `<section class="post-card">
  ${meta(fmtDate(p.date), `${p.readingTime} min read`)}
  <h2><a href="/post/${esc(p.slug)}">${esc(p.title)}</a></h2>
  <p>${esc(p.subtitle || p.excerpt)}</p>
</section>`).join('\n');
  const body = `<section class="author-page">
  <img src="${esc(author.avatar)}" alt="${esc(author.name)}" width="96" height="96">
  <h1>${esc(author.name)}</h1>
  <p class="tagline">${esc(author.tagline)}</p>
  ${author.bio ? `<p class="a-bio">${esc(author.bio)}</p>` : ''}
  ${author.location ? `<div class="a-loc">◦ ${esc(author.location)}</div>` : ''}
  ${links ? `<div class="a-links">${links}</div>` : ''}
</section>
<h2 class="list-title">Writing</h2>
${list || '<p class="state">Nothing published yet.</p>'}`;
  const description = author.bio || `Writing by ${author.name} on theunsaid.`;
  return layout({
    base, path: `/author/${author.id}`, title: author.name, description, type: 'profile', image: author.avatar,
    schema: { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: author.name, description: author.bio, image: abs(base, author.avatar), url: `${base}/author/${author.id}` } },
    body,
  });
}

export function notFoundPage(base) {
  return layout({
    base, path: '/404', title: 'Not found', description: 'This page does not exist.', robots: 'noindex',
    body: '<p class="state">This page does not exist.</p><a class="back" href="/">← all writing</a>',
  });
}
