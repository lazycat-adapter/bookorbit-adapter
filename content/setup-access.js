if (ctx.request.method !== 'POST' || ctx.request.path !== '/api/v1/auth/setup') return;

const site = ctx.headers.get('Sec-Fetch-Site');
if (!ctx.safe_uid || ctx.headers.get('X-HC-User-Role') !== 'ADMIN' ||
    ctx.headers.get('Origin') !== 'https://' + ctx.request.host || (site && site !== 'same-origin')) {
  ctx.headers.del('x-setup-token');
  ctx.response.send(403, '请微服管理员从应用初始化页面创建首个账号。');
  return;
}
