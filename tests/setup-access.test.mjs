import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const apply = new Function('ctx', readFileSync(new URL('../content/setup-access.js', import.meta.url), 'utf8'));

function request({ user = 'admin', role = 'ADMIN', origin = 'https://bookorbit.box', site = 'same-origin',
                   method = 'POST', path = '/api/v1/auth/setup' } = {}) {
  const headers = new Map(Object.entries({
    'Origin': origin, 'Sec-Fetch-Site': site, 'X-HC-User-Role': role, 'x-setup-token': 'client-value'
  }));
  let status;
  apply({
    request: { method, path, host: 'bookorbit.box' }, safe_uid: user,
    headers: { get: key => headers.get(key), set: (k, v) => headers.set(k, v), del: k => headers.delete(k) },
    response: { send: code => { status = code; } },
  });
  return { token: headers.get('x-setup-token'), status };
}

test('same-origin administrator setup forwards the operator-supplied token', () => {
  assert.deepEqual(request(), { token: 'client-value', status: undefined });
});

test('untrusted setup requests cannot forward client or server tokens', () => {
  for (const options of [{ role: 'NORMAL' }, { user: '' }, { origin: '' }, { origin: 'https://other.box' }, { site: 'cross-site' }]) {
    assert.deepEqual(request(options), { token: undefined, status: 403 });
  }
});

test('other methods and paths never get the server token', () => {
  for (const options of [{ method: 'GET' }, { path: '/api/v1/auth/setup-status' }]) {
    assert.notEqual(request(options).token, 'instance-token');
  }
});
