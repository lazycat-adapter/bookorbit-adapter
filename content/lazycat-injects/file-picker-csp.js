// The chooser embeds Files. BookOrbit's EPUB loader fetches a blob URL when
// an embedded browser leaves its chapter iframe at about:blank.
if (!ctx.safe_uid || ctx.status !== 200 || !['GET', 'HEAD'].includes(ctx.request.method)) return;
const mime = (ctx.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
if (mime !== 'text/html') return;

const domain = String(ctx.params.boxDomain || '').toLowerCase();
if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) return;
const origin = 'https://file.' + domain;
const name = 'Content-Security-Policy';
const policies = ctx.headers.getValues(name) || [];
const updated = policies.map(policy =>
  // Commas separate policies within a single header. Semicolons separate directives.
  policy.replace(/(^|[;,])\s*(frame-src|connect-src)(?=\s|[;,]|$)([^;,]*)/gi, (directive, separator, type, sources) => {
    const source = type.toLowerCase() === 'connect-src' ? 'blob:' : origin;
    if (sources.toLowerCase().trim().split(/\s+/).includes(source)) return directive;
    return directive + ' ' + source;
  })
);
if (updated.some((value, index) => value !== policies[index])) ctx.headers.set(name, updated);
