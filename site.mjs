/**
 * Public, read-only, server-rendered pages:
 *   /  /post/:slug  /author/:id  /sitemap.xml  /robots.txt  /feed.xml
 * Every article is a real HTML page with its own title, description, canonical URL,
 * Open Graph tags and JSON-LD, so search engines can index each one individually.
 */
import { esc, SLUG_RE, SEC_HEADERS } from '../../lib/util.mjs';
import * as db from '../../lib/store.mjs';
import { homePage, postPage, authorPage, notFoundPage } from '../../lib/templates.mjs';

const CACHE = {
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Netlify-CDN-Cache-Control': 'public, s-maxage=10', // short on purpose: edits and removals show up within seconds
};

const page = (html, status = 200) =>
  new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...SEC_HEADERS, ...(status === 200 ? CACHE : { 'Cache-Control': 'no-store' }) },
  });

const text = (body, type) =>
  new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, ...CACHE } });

export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Read only', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  try {
    const url = new URL(req.url);
    const base = (process.env.SITE_URL || process.env.URL || url.origin).replace(/\/+$/, '');
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/robots.txt') {
      return text(
        `User-agent: *\nAllow: /\nAllow: /api/media/\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`,
        'text/plain'
      );
    }

    const [posts, authors] = await Promise.all([db.postsMeta(), db.getAuthors()]);

    if (path === '/') return page(homePage({ base, posts, authors }));

    if (path === '/sitemap.xml') {
      const u = (loc, last) => `<url><loc>${esc(loc)}</loc>${last ? `<lastmod>${last}</lastmod>` : ''}</url>`;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        [u(base + '/', posts[0]?.date),
         ...posts.map((p) => u(`${base}/post/${p.slug}`, (p.updated || p.date).slice(0, 10))),
         ...authors.map((a) => u(`${base}/author/${a.id}`))].join('\n') + '\n</urlset>\n';
      return text(xml, 'application/xml');
    }

    if (path === '/feed.xml') {
      const items = posts.slice(0, 30).map((p) => `<item><title>${esc(p.title)}</title><link>${base}/post/${p.slug}</link><guid>${base}/post/${p.slug}</guid><pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate><description>${esc(p.excerpt)}</description></item>`).join('\n');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>The Unsaid</title><link>${base}/</link><description>Words left unspoken</description>\n${items}\n</channel></rss>\n`;
      return text(xml, 'application/rss+xml');
    }

    let m = path.match(/^\/post\/([^/]+)$/);
    if (m) {
      const slug = m[1];
      const post = SLUG_RE.test(slug) ? await db.getPost(slug) : null;
      if (!post || post.status !== 'published') return page(notFoundPage(base), 404);
      const author = authors.find((a) => a.id === post.author);
      if (!author) return page(notFoundPage(base), 404);
      const i = posts.findIndex((p) => p.slug === slug);
      return page(postPage({ base, post, author, next: posts[i - 1], prev: posts[i + 1] }));
    }

    m = path.match(/^\/author\/([^/]+)$/);
    if (m) {
      const author = authors.find((a) => a.id === m[1]);
      if (!author) return page(notFoundPage(base), 404);
      return page(authorPage({ base, author, posts: posts.filter((p) => p.author === author.id) }));
    }

    return page(notFoundPage(base), 404);
  } catch (e) {
    console.error(e);
    return new Response('Server error', { status: 500 });
  }
};

export const config = { path: ['/', '/post/*', '/author/*', '/sitemap.xml', '/robots.txt', '/feed.xml'] };
