import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

const chrome = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const file = new URL('../content/auth-login.js', import.meta.url);
const source = readFileSync(file, 'utf8');

test('BookOrbit mounts native forms, submits once, and fills only the matching current password', {
  skip: !chrome && 'Set CHROME_BIN to run the browser test.',
}, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'bookorbit-login-test-'));
  t.after(() => rmSync(profile, { recursive: true, force: true, maxRetries: 4 }));
  const page = `<!doctype html><div id="app"></div><output id="result">pending</output><script>
const root = document.querySelector('#app');
const login = '<section class="auth-plate" aria-labelledby="auth-plate-heading"><form><input id="username" type="text" autocomplete="username" required><input id="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button></form></section>';
const change = '<form><input id="cp-current" type="password" autocomplete="current-password"><input id="cp-new" type="password" autocomplete="new-password"><input id="cp-confirm" type="password" autocomplete="new-password"><button type="submit">Change</button></form>';
const pause = () => new Promise(r => setTimeout(r, 80));
const check = (value, why) => { if (!value) throw Error(why); };
const credential = { id: 7, username: 'Reader', password: 'Fixture-only9' };
let actor = 8, reads = 0, submits = 0, inputs = 0;
const ctx = { safe_uid: 'owner', request: {host:location.host}, persist: { async get() { reads++; return credential; } } };
const inject = () => (async function(ctx) { ${source} })(ctx);
const route = path => history.replaceState(null, '', path);
window.fetch = async url => {
  check(url === '/api/v1/auth/me', 'unexpected request');
  return new Response(JSON.stringify({id:actor, username:'Reader'}), {status:200});
};
document.addEventListener('submit', e => { e.preventDefault(); submits++; });
document.addEventListener('input', () => inputs++);
(async () => {
  route('/setup'); root.innerHTML = login; inject(); await pause();
  check(reads === 0 && submits === 0, 'read credentials on setup');
  root.innerHTML = ''; route('/login'); inject(); await pause();
  root.innerHTML = login; await pause();
  check(document.querySelector('#password').value === credential.password, 'login password missing');
  check(document.querySelector('#username').value === credential.username, 'login username missing');
  check(inputs === 2 && submits === 1, 'native v-model events or submit missing');
  inject(); await pause(); check(submits === 1, 'second automatic submit');
  root.innerHTML = ''; route('/settings/account/profile'); inject(); document.body.insertAdjacentHTML('beforeend',change);
  await pause(); check(!document.querySelector('#cp-current').value, 'wrong account received a password');
  document.querySelector('#cp-current').form.remove(); actor = 7;
  document.body.insertAdjacentHTML('beforeend',change); await pause();
  check(document.querySelector('#cp-current').value === credential.password, 'missing current password');
  check(!document.querySelector('#cp-new').value && !document.querySelector('#cp-confirm').value && submits === 1,'changed new password or submitted');
  // A new mount after SPA logout leaves the form available for another account.
  document.querySelector('#cp-current').form.remove(); route('/login'); root.innerHTML = login; inject(); await pause();
  check(!document.querySelector('#password').value && submits === 1, 'resumed after logout');
  document.querySelector('#result').textContent = 'pass';
})().catch(e => document.querySelector('#result').textContent = e.message);
</script>`;
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(req.url === '/setup' ? page : '');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/setup';
  const { stdout } = await promisify(execFile)(chrome, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-background-networking', '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', url,
  ], { timeout: 20000 });
  assert.equal(stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1], 'pass');
});
