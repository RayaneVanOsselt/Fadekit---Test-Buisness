import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALPHABET, generateCode, normalizeCode, hashCode, encryptSecret, decryptSecret, randomToken, safeEqual, maskEmail, b64url, orderRef, licenseRef } from '../../supabase/functions/api/lib/crypto.js';

const KEY = b64url(new Uint8Array(32).fill(3));
const PEPPER = 'p'.repeat(40);

test('codes: format, alphabet, uniqueness over 50k draws', () => {
  const seen = new Set();
  for (let i = 0; i < 50_000; i++) {
    const c = generateCode();
    assert.match(c, /^FADE-[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    seen.add(c);
  }
  assert.equal(seen.size, 50_000);
  assert.equal(ALPHABET.length, 32); // 16 symbols x 5 bits = 80 bits
});

test('codes: symbols are uniformly distributed (no modulo bias)', () => {
  const counts = new Map();
  const N = 20_000;
  for (let i = 0; i < N; i++) for (const ch of generateCode().slice(5).replace(/-/g, '')) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const expected = (N * 16) / 32;
  assert.equal(counts.size, 32);
  for (const [ch, n] of counts) assert.ok(Math.abs(n - expected) / expected < 0.06, `${ch}: ${n}`);
});

test('normalizeCode accepts human typing, rejects garbage', () => {
  const c = 'FADE-X7K9-M2P4-R8T6-0A1B';
  assert.equal(normalizeCode('fade x7k9 m2p4 r8t6 oa1b'), c);
  assert.equal(normalizeCode('X7K9M2P4R8T6OAIB'), c);
  assert.equal(normalizeCode('  fade-x7k9-m2p4-r8t6-0alb '), c);
  for (const bad of ['', 'FADE-1234', 'FADE-UUUU-UUUU-UUUU-UUUU', 'x'.repeat(80), null, 42, 'FADE-X7K9-M2P4-R8T6-0A1B-9999']) assert.equal(normalizeCode(bad), null, String(bad));
});

test('hashes are keyed and domain-separated', async () => {
  const h1 = await hashCode(PEPPER, 'FADE-AAAA-AAAA-AAAA-AAAA');
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.notEqual(h1, await hashCode('q'.repeat(40), 'FADE-AAAA-AAAA-AAAA-AAAA'));
  await assert.rejects(hashCode('short', 'x'));
});

test('outbox encryption round-trips and detects tampering', async () => {
  const enc = await encryptSecret(KEY, 'FADE-AAAA-BBBB-CCCC-DDDD');
  assert.ok(!enc.includes('AAAA'));
  assert.equal(await decryptSecret(KEY, enc), 'FADE-AAAA-BBBB-CCCC-DDDD');
  const [v, iv, ct] = enc.split('.');
  const flipped = `${v}.${iv}.${ct.slice(0, -2)}${ct.at(-2) === 'A' ? 'B' : 'A'}${ct.at(-1)}`;
  await assert.rejects(decryptSecret(KEY, flipped));
  await assert.rejects(decryptSecret(b64url(new Uint8Array(32).fill(9)), enc));
  await assert.rejects(encryptSecret(b64url(new Uint8Array(16)), 'x'));
});

test('tokens, refs, helpers', () => {
  assert.match(randomToken(), /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(randomToken(), randomToken());
  assert.match(orderRef(), /^FK-[0-9A-HJKMNP-TV-Z]{10}$/);
  assert.match(licenseRef(), /^LIC-[0-9A-HJKMNP-TV-Z]{10}$/);
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(maskEmail('jean@example.com'), 'j***@example.com');
});
