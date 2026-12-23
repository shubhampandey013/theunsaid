'use strict';
// Progressive enhancement only: the site works fully without JavaScript.
document.addEventListener('click', async (e) => {
  // author byline -> details dialog (without JS it simply links to the author page)
  const a = e.target.closest('[data-author]');
  if (a) {
    const d = document.getElementById(a.dataset.author);
    if (d && d.showModal) { e.preventDefault(); d.showModal(); }
    return;
  }
  // click on the dimmed backdrop closes the dialog
  if (e.target instanceof HTMLDialogElement) { e.target.close(); return; }

  const s = e.target.closest('[data-share]');
  if (s) {
    const data = { title: s.dataset.title || document.title, url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); s.textContent = 'Link copied'; setTimeout(() => (s.textContent = 'Share'), 1800); }
    } catch { /* user cancelled */ }
  }
});
