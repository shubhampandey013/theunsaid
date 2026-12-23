// Runs on Netlify before deploy: puts the flat files into the folders the site needs.
import fs from 'node:fs';
import path from 'node:path';

const MAP = {
  'api.mjs': 'netlify/functions/api.mjs',
  'site.mjs': 'netlify/functions/site.mjs',
  'auth.mjs': 'lib/auth.mjs',
  'render.mjs': 'lib/render.mjs',
  'seed.mjs': 'lib/seed.mjs',
  'store.mjs': 'lib/store.mjs',
  'templates.mjs': 'lib/templates.mjs',
  'util.mjs': 'lib/util.mjs',
  'style.css': 'public/css/style.css',
  'site.js': 'public/js/site.js',
  '404.html': 'public/404.html',
  'bg.svg': 'public/img/bg.svg',
  'author.svg': 'public/img/author.svg',
  'admin.html': 'public/admin/index.html',
  'admin.js': 'public/admin/admin.js',
  'admin.css': 'public/admin/admin.css',
};

for (const [src, dest] of Object.entries(MAP)) {
  if (!fs.existsSync(src)) throw new Error(`Missing file in repository: ${src} (upload every file)`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}
console.log(`Arranged ${Object.keys(MAP).length} files.`);
