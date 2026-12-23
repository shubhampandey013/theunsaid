/**
 * Markdown -> safe HTML. Runs only when an admin saves a post (never per visitor).
 * No extra sanitiser library: raw HTML typed into a post is shown as plain text,
 * and links / images are only allowed to use http(s), mailto or this site's own paths.
 */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const okLink = (h) => /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(String(h || '').trim());
const okImage = (h) => /^(https?:\/\/|\/(?!\/))/i.test(String(h || '').trim());

export async function renderMarkdown(md) {
  const { Marked, Renderer } = await import('marked');
  const r = new Renderer();

  r.html = (html) => esc(typeof html === 'string' ? html : html?.text ?? html?.raw ?? '');

  r.link = (href, title, text) => {
    if (typeof href === 'object') ({ href, title, text } = href); // newer marked versions pass one object
    if (!okLink(href)) return text;
    return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''} rel="noopener noreferrer">${text}</a>`;
  };

  r.image = (href, title, text) => {
    if (typeof href === 'object') ({ href, title, text } = href);
    if (!okImage(href)) return '';
    return `<img src="${esc(href)}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ''} loading="lazy">`;
  };

  const marked = new Marked({ gfm: true, async: false, renderer: r });
  return marked.parse(String(md || ''));
}
