import crypto from 'node:crypto';

const COOKIE = 'tu_admin';
const TTL_MS = 12 * 60 * 60 * 1000;

export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const key = () => process.env.ADMIN_SECRET || process.env.ADMIN_PASSWORD || '';
const sign = (payload) => crypto.createHmac('sha256', key()).update(payload).digest('base64url');

export const configured = () => !!process.env.ADMIN_PASSWORD;

export function checkPassword(input) {
  const a = crypto.createHash('sha256').update(String(input ?? '')).digest();
  const b = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD || '\u0000').digest();
  return crypto.timingSafeEqual(a, b);
}

export function makeToken() {
  const payload = String(Date.now() + TTL_MS);
  return `${payload}.${sign(payload)}`;
}

function verifyToken(tok) {
  if (!tok || !key()) return false;
  const [payload, sig] = String(tok).split('.');
  if (!payload || !sig) return false;
  const good = sign(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(payload) > Date.now();
}

function getCookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}

/** Valid signed cookie, and (for writes) the custom header that cross-site pages cannot send. */
export function isAdmin(req) {
  if (!verifyToken(getCookie(req, COOKIE))) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return req.headers.get('x-requested-with') === 'theunsaid-admin';
  }
  return true;
}

export const hasCustomHeader = (req) => req.headers.get('x-requested-with') === 'theunsaid-admin';

export function sessionCookie(token, clear = false) {
  const secure = process.env.LOCAL_DEV ? '' : ' Secure;';
  return `${COOKIE}=${clear ? '' : token}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=${clear ? 0 : TTL_MS / 1000}`;
}
