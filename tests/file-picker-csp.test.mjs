import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const apply = new Function('ctx', readFileSync(new URL('../content/lazycat-injects/file-picker-csp.js', import.meta.url), 'utf8'));
const origin = 'https://file.box.example';
const key = 'Content-Security-Policy';
const sample = "default-src 'self';frame-ancestors 'self';script-src 'self' 'wasm-unsafe-eval';frame-src 'self' blob:;worker-src 'self' blob:";

function run(policies, overrides = {}) {
  const headers = new Map([
    ['Content-Type', 'text/html; charset=utf-8'], [key, policies],
    ['Content-Security-Policy-Report-Only', ["default-src 'none'"]], ['X-Frame-Options', 'SAMEORIGIN'],
  ]);
  for (const [name, value] of Object.entries(overrides.headers || {})) headers.set(name, value);
  apply({
    safe_uid: 'test', status: 200, request: { method: 'GET', host: 'bookorbit.box.example' },
    params: { boxDomain: 'box.example' }, ...overrides,
    headers: { get: k => headers.get(k), getValues: k => headers.get(k) || [], set: (k, v) => headers.set(k, v) },
  });
  assert.deepEqual(headers.get('Content-Security-Policy-Report-Only'), ["default-src 'none'"]);
  assert.equal(headers.get('X-Frame-Options'), 'SAMEORIGIN');
  return headers.get(key);
}

test('adds only this box Files origin to the existing BookOrbit frame-src', () => {
  assert.deepEqual(run([sample]), [sample.replace("frame-src 'self' blob:", "frame-src 'self' blob: " + origin)]);
});

test('allows the EPUB fallback to fetch blob URLs without extending network or script origins', () => {
  const policy = "default-src 'self';connect-src 'self' wss:;frame-src 'self' blob:;worker-src 'self';script-src 'self'";
  const expected = policy.replace("connect-src 'self' wss:", "connect-src 'self' wss: blob:")
    .replace("frame-src 'self' blob:", "frame-src 'self' blob: " + origin);
  assert.deepEqual(run([policy]), [expected]);
  assert.deepEqual(run([expected]), [expected]);
});

test('preserves individual policies and comma-separated policies and avoids duplicate sources', () => {
  const policies = [
    "default-src 'self';FRAME-SRC 'self', frame-src blob:;connect-src 'none'",
    "frame-src 'self' " + origin, "default-src 'none'",
  ];
  const expected = [
    "default-src 'self';FRAME-SRC 'self' " + origin + ", frame-src blob: " + origin + ";connect-src 'none' blob:",
    policies[1], policies[2],
  ];
  assert.deepEqual(run(policies), expected);
  assert.deepEqual(run(expected), expected);
});

test('skips non-HTML responses, errors, anonymous requests and invalid domains', () => {
  for (const options of [
    { headers: { 'Content-Type': 'application/json' } }, { status: 403 }, { safe_uid: '' },
    { params: { boxDomain: 'box.example; script-src *' } },
  ]) assert.deepEqual(run([sample], options), [sample]);
  assert.deepEqual(run([]), []);
});
