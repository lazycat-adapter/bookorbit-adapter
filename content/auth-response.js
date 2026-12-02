if (!ctx.safe_uid || ctx.request.method !== 'POST') return;
try {
  const pending = ctx.flow.get('bookorbit.candidate');
  if (!pending || pending.uid !== ctx.safe_uid) return;
  const status = { setup: 201, register: 201, login: 200, change: 204 };
  if (status[pending.action] !== ctx.status) return;

  const key = 'bookorbit.login.v1';
  const current = ctx.persist.get(key) || null;
  const previous = pending.previous;
  // A delayed successful login must not overwrite a newer binding or password.
  if (current?.id !== previous?.id || current?.username !== previous?.username ||
      current?.password !== previous?.password) return;

  let user = current;
  if (pending.action !== 'change') {
    const result = ctx.body.getJSON();
    user = pending.action === 'register' ? result : result?.user;
    if (pending.action !== 'register' && (typeof result?.accessToken !== 'string' || !result.accessToken)) return;
    if (pending.action === 'setup' && user?.isSuperuser !== true) return;
  }
  if (!Number.isSafeInteger(user?.id) || user.id < 1 || typeof user.username !== 'string' ||
      user.username.toLowerCase() !== pending.username.toLowerCase()) return;
  ctx.persist.set(key, { id: user.id, username: user.username, password: pending.password });
} catch {
  // Failing to remember a password does not change the native response.
}
