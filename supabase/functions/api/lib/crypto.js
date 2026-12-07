// Cryptographic helpers (Web Crypto only: runs in Deno/Supabase Edge and Node 22 tests).
//
// Activation codes: FADE-XXXX-XXXX-XXXX-XXXX = 16 symbols from the Crockford base32 alphabet
// (no I, L, O, U) drawn with crypto.getRandomValues -> 80 bits of entropy. They are never stored:
// the database keeps HMAC-SHA256(pepper, code) only. Combined with server-side rate limiting
// (a few attempts per IP/e-mail and hour), guessing a code is not feasible.

export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const enc = new TextEncoder();
const dec = new TextDecoder();

export function randomSymbols(n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  let s = '';
  for (const b of bytes) s += ALPHABET[b & 31]; // 256 is a multiple of 32: no modulo bias
  return s;
}

export function generateCode() {
  const r = randomSymbols(16);
  return `FADE-${r.slice(0, 4)}-${r.slice(4, 8)}-${r.slice(8, 12)}-${r.slice(12, 16)}`;
}

/** Canonical form of a code typed by a human, or null when it cannot be a valid code. */
export function normalizeCode(input) {
  if (typeof input !== 'string' || input.length > 64) return null;
  let s = input.toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length === 20 && s.startsWith('FADE')) s = s.slice(4); // a 16-symbol body may itself start with FADE
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== 16 || ![...s].every((c) => ALPHABET.includes(c))) return null;
  return `FADE-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}

export const orderRef = () => `FK-${randomSymbols(10)}`;
export const licenseRef = () => `LIC-${randomSymbols(10)}`;

export function b64url(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s) {
  const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** 256-bit random token (sessions, recovery links, order status tokens). */
export function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

const keyCache = new Map();
async function hmacKey(secret) {
  if (!keyCache.has(secret)) keyCache.set(secret, crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  return keyCache.get(secret);
}

export async function hmacHex(secret, message) {
  if (!secret || secret.length < 32) throw new Error('secret too short');
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message)));
}

/** Keyed hashes stored in the database (domain-separated). */
export const hashCode = (pepper, canonicalCode) => hmacHex(pepper, `code:${canonicalCode}`);
export const hashToken = (pepper, token) => hmacHex(pepper, `token:${token}`);
export const hashIp = (pepper, ip) => hmacHex(pepper, `ip:${ip}`).then((h) => h.slice(0, 24));

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* AES-256-GCM for the short-lived copy of a code/link waiting in the e-mail outbox. */
async function aesKey(keyB64) {
  const raw = fromB64url(keyB64);
  if (raw.length !== 32) throw new Error('FK_OUTBOX_KEY must be 32 bytes (base64url)');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(keyB64, plaintext) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyB64), enc.encode(plaintext));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

export async function decryptSecret(keyB64, payload) {
  const [v, iv, ct] = String(payload).split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('bad secret payload');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(keyB64), fromB64url(ct));
  return dec.decode(pt);
}

export function maskEmail(email) {
  const [user, domain] = String(email).split('@');
  if (!domain) return '***';
  return `${user.slice(0, 1)}***@${domain}`;
}
