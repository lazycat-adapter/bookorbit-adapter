// Observe only the browser's native password forms. The unmodified request goes to BookOrbit.
const { path, host, method } = ctx.request;
const actions = {
  '/api/v1/auth/setup': 'setup',
  '/api/v1/auth/register': 'register',
  '/api/v1/auth/login': 'login',
  '/api/v1/auth/change-password': 'change',
};
const action = actions[path];
const site = ctx.headers.get('Sec-Fetch-Site');
if (!ctx.safe_uid || !action || method !== 'POST' ||
    ctx.headers.get('Origin') !== 'https://' + host || (site && site !== 'same-origin')) return;

try {
  const body = ctx.body.getJSON();
  if (!body || body.clientKind) return;
  const previous = ctx.persist.get('bookorbit.login.v1') || null;
  let { username, password } = body;
  if (action === 'change') {
    // BookOrbit's JWT guard prefers the bearer header. Its native 204 later
    // confirms both the signed subject and the current password.
    const bearer = /^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/i.exec(ctx.headers.get('Authorization') || '');
    if (!previous || !bearer || typeof body.currentPassword !== 'string' || !body.currentPassword) return;
    const encoded = bearer[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(ctx.base64.decode(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
    if (claims.sub !== previous.id) return;
    username = previous.username;
    password = body.newPassword;
  }
  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) return;
  ctx.flow.set('bookorbit.candidate', { uid: ctx.safe_uid, action, previous, username, password });
} catch {
  // Malformed input and unavailable storage leave the native form in control.
}
