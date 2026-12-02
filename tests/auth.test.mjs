import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const hook = name => new Function('ctx', readFileSync(new URL('../content/' + name + '.js', import.meta.url), 'utf8'));
const key = 'bookorbit.login.v1';
const admin = { username: 'READER', password: 'Original-Secret9' };
const account = { id: 7, username: 'Reader', isSuperuser: true };
const session = { user: account, accessToken: 'issued-token' };

function gateway() {
  const stores = new Map();
  const store = uid => {
    if (!stores.has(uid)) stores.set(uid, new Map());
    return stores.get(uid);
  };
  const start = (uid, action, input, headers = {}, method = 'POST') => {
    const ctx = {
      safe_uid: uid, request: { method, path: '/api/v1/auth/' + action, host: 'books.test' },
      headers: new Headers({ Origin: 'https://books.test', ...headers }),
      body: { getJSON: () => input }, flow: new Map(), persist: store(uid),
      base64: { decode: s => Buffer.from(s, 'base64').toString() },
    };
    hook('auth-request')(ctx);
    return (status, output, responseUid = uid) => hook('auth-response')({
      ...ctx, safe_uid: responseUid, status, body: { getJSON: () => output },
    });
  };
  return { start, store };
}

test('setup, registration and login remember only the confirmed canonical account in its platform user store', () => {
  const g = gateway();
  const finish = g.start('one', 'setup', { ...admin, email: 'a@example.org', name: 'Reader' }, { 'X-Setup-Token': 'setup-secret' });
  assert.equal(g.store('one').size, 0);
  finish(201, session);
  const want = { id: 7, username: 'Reader', password: admin.password };
  assert.deepEqual(g.store('one').get(key), want);
  g.start('two', 'register', { username: 'user2', password: 'UserPass9' })(201, { id: 8, username: 'user2', name: 'User' });
  assert.deepEqual(g.store('two').get(key), { id: 8, username: 'user2', password: 'UserPass9' });
  g.start('three', 'login', admin)(200, session);
  assert.deepEqual(g.store('three').get(key), want);
});

test('foreign, failed, different account, malformed, native-app or unconfirmed operations do not save', () => {
  const g = gateway();
  g.start('', 'login', admin)(200, session);
  g.start('id', 'login', admin, { Origin: 'https://wrong.test' })(200, session);
  g.start('id', 'login', admin, { 'Sec-Fetch-Site': 'cross-site' })(200, session);
  g.start('id', 'login', admin, {}, 'PUT')(200, session);
  g.start('id', 'login', { ...admin, clientKind: 'native' })(200, session);
  g.start('id', 'login', admin)(200, session, 'other-id');
  g.start('id', 'login', admin)(401, session);
  g.start('id', 'login', admin)(200, { user: account });
  g.start('id', 'login', admin)(200, { ...session, user: { ...account, username: 'other' } });
  g.start('id', 'register', admin)(409, account);
  g.start('id', 'setup', admin)(403, session);
  g.start('id', 'reset-password', admin)(204);
  assert.equal(g.store('id').size, 0);
  assert.equal(g.store('').size, 0);
});

test('rotation only updates the authenticated, previously bound account and a delayed login cannot undo it', () => {
  const g = gateway();
  g.start('one', 'login', admin)(200, session);
  const delayed = g.start('one', 'login', admin);
  const change = { currentPassword: admin.password, newPassword: 'Replacement-Secret3' };
  const bearer = sub => ({ Authorization: 'Bearer header.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.signature' });
  g.start('one', 'change-password', change, bearer(9))(204);
  g.start('one', 'change-password', change, bearer(7))(401);
  assert.equal(g.store('one').get(key).password, admin.password);
  g.start('one', 'change-password', change, bearer(7))(204);
  delayed(200, session);
  assert.equal(g.store('one').get(key).password, change.newPassword);
});
