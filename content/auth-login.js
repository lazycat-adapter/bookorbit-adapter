// BookOrbit 3.11.0 uses Vue Router, native password forms and a teleported change dialog.
if (!ctx.safe_uid || !window.isSecureContext || window.self !== window.top ||
    location.host !== ctx.request.host || !document.querySelector('#app')) return;

const ownerKey = 'bookorbit.lazycat-session-owner';
const owner = localStorage.getItem(ownerKey);
if (owner && owner !== ctx.safe_uid) {
  // A shared browser can retain BookOrbit's HttpOnly cookies across LazyCat account changes.
  // Let the native logout expire them and reload to discard the old in-memory access token.
  if (!window.__bookorbitChangingOwner) {
    window.__bookorbitChangingOwner = true;
    void fetch('/api/v1/auth/logout', {
      method: 'POST', credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
    }).then(response => {
      if (response.ok) {
        localStorage.setItem(ownerKey, ctx.safe_uid);
        location.reload();
      }
    }).catch(() => {}).finally(() => { window.__bookorbitChangingOwner = false; });
  }
  return;
}
localStorage.setItem(ownerKey, ctx.safe_uid);
if (window.__bookorbitPasswordObserver) return;
window.__bookorbitPasswordObserver = true;
const seen = new WeakSet();
let allowLogin = true;
// The user owns an interactive page, including the login form reached by explicitly signing out.
for (const type of ['pointerdown', 'keydown', 'input']) {
  document.addEventListener(type, e => { if (e.isTrusted) allowLogin = false; }, { capture: true, once: false });
}

function fill(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function loginForm() {
  if (location.pathname !== '/login' || document.getElementById('login-error') ||
      new URLSearchParams(location.search).has('reset')) return null;
  const form = document.querySelector('#app section.auth-plate[aria-labelledby="auth-plate-heading"] form');
  const username = form?.querySelector('input#username[autocomplete="username"]');
  const password = form?.querySelector('input#password[type="password"][autocomplete="current-password"]');
  const submit = form?.querySelector('button[type="submit"]');
  if (username && password && submit && !username.disabled && !password.disabled && !submit.disabled &&
      !username.value && !password.value) return { form, username, password, submit };
}

async function update() {
  if (localStorage.getItem(ownerKey) !== ctx.safe_uid || window.__bookorbitChangingOwner) return;
  const login = allowLogin && loginForm();
  if (login && !seen.has(login.form)) {
    seen.add(login.form);
    const saved = await ctx.persist.get('bookorbit.login.v1');
    if (!allowLogin || !saved?.username || !saved.password || loginForm()?.form !== login.form ||
        localStorage.getItem(ownerKey) !== ctx.safe_uid || window.__bookorbitChangingOwner) return;
    allowLogin = false;
    fill(login.username, saved.username);
    fill(login.password, saved.password);
    login.form.requestSubmit(login.submit);
    return;
  }

  const current = document.querySelector('input#cp-current[type="password"][autocomplete="current-password"]');
  const form = current?.form;
  if (!form || seen.has(form) || current.value ||
      !form.querySelector('#cp-new[autocomplete="new-password"]') ||
      !form.querySelector('#cp-confirm[autocomplete="new-password"]')) return;
  seen.add(form);
  const response = await fetch('/api/v1/auth/me', {
    credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) return;
  const user = await response.json();
  const saved = await ctx.persist.get('bookorbit.login.v1');
  if (saved?.id !== user.id || !saved?.password || !current.isConnected || current.value || current.disabled ||
      localStorage.getItem(ownerKey) !== ctx.safe_uid || window.__bookorbitChangingOwner) return;
  fill(current, saved.password);
}

const refresh = () => { void update().catch(() => {}); };
new MutationObserver(refresh).observe(document.documentElement, { childList: true, subtree: true });
refresh();
