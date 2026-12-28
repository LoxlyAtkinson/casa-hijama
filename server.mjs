import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createGzip, gzipSync } from 'node:zlib';
import { handleApi } from './server/api.mjs';
import { businessProfileFromSettings } from './server/business-profile.mjs';
import { publicContentDefaults, safePublicContent } from './server/content-cms.mjs';
import { databaseConfigured, readyDb, settings } from './server/db.mjs';
import { mediaPathParts } from './server/media-cms.mjs';
import { createPublicPageReader } from './server/public-page-content.mjs';
import { localBusinessScript } from './server/structured-data.mjs';
import { extendedContentFields, navPages, seoKeys } from './shared/content-fields.mjs';
import { startOutboxWorker } from './server/notifications.mjs';
import { startQuoteDeliveryWorker } from './server/order-quote-delivery.mjs';
import { startTestPaymentWorker } from './server/payment-checkout.mjs';
import { startAdminLoginLimitCleanup } from './server/admin-login-limit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist');
const recoveryInspection = process.env.CASA_RECOVERY_INSPECTION === '1';
const pageRoutes = new Set(['/', '/products', '/cupping-therapy', '/more-information', '/admin', '/super-admin', '/order-payment', '/order-status']);
const homeMediaFields = extendedContentFields.filter(field => ['home_hero_image_desktop', 'home_hero_image_mobile', 'home_film_poster_image'].includes(field.key));
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

/** Published words for the first HTML response, even when unrelated settings stall. */
const publicPage = createPublicPageReader({ readyDb, readContent: safePublicContent, readSettings: settings, defaults: publicContentDefaults });

/** What the browser needs before its first paint. main.js and the inline Home script only read it. */
function firstPaintConfig(content) {
  const media = homeMediaFields.map(field => {
    const value = content[field.key];
    return [field.key, field.options.some(([path]) => path === value) || mediaPathParts(value) ? value : field.fallback];
  });
  const config = Object.fromEntries([...media, ...['film_choice', ...Object.keys(navPages)].map(key => [key, content[key]])]);
  return JSON.stringify(config).replaceAll('<', '\\u003c');
}

const introKeys = {
  '/': [['home_hero_title'], 'home_hero_body'],
  '/cupping-therapy': [['treatment_hero_lead', 'treatment_hero_emphasis'], 'treatment_hero_body'],
  '/more-information': [['information_hero_lead', 'information_hero_emphasis'], 'information_hero_body'],
  '/products': [['shop_hero_lead', 'shop_hero_emphasis'], 'shop_hero_body'],
};
function noscriptPage(route, { content, values }) {
  const profile = businessProfileFromSettings(values);
  const phone = `0${profile.callPhone.slice(2)}`;
  const whatsapp = /^\d{8,15}$/.test(String(values.whatsapp_phone || '')) ? values.whatsapp_phone : '27838738292';
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(values.contact_email || '')) ? values.contact_email : 'casahijama.cpt@gmail.com';
  const [heading, intro] = introKeys[route];
  const links = Object.entries(navPages).map(([key, path]) => `<a href="${path}">${escapeHtml(content[key])}</a>`).join(' · ');
  const products = route === '/products'
    ? '<h2>The wellness collection</h2><p class="nojs-note">Catalog products are not treatments for aches or pain. Check suitability with a clinician before using a supplement. Prices and availability are confirmed by Casa Hijama.</p><p>Ask Casa Hijama for the current product collection and prices.</p>' : '';
  return `<main class="nojs"><div class="nojs-header"><strong>${escapeHtml(`CASA HIJAMA · ${profile.suburb}, ${profile.city}`.toUpperCase())}</strong><nav aria-label="Pages"><p>${links}</p></nav><h1>${escapeHtml(heading.map(key => content[key]).join(' '))}</h1><p>${escapeHtml(content[intro])}</p><div class="nojs-contact"><a href="https://wa.me/${whatsapp}?text=Assalamu%20alaikum%20Casa%20Hijama%2C%20I%20would%20like%20to%20enquire%20about%20a%20product.">Enquire on WhatsApp ↗</a><a href="tel:+${profile.callPhone}">${phone.slice(0, 3)} ${phone.slice(3, 6)} ${phone.slice(6)}</a><a href="mailto:${escapeHtml(email)}">Email Casa Hijama</a></div></div><section>${products}<p>${escapeHtml(`${profile.street}, ${profile.suburb}, ${profile.city} ${profile.postalCode}`)}</p></section></main>`;
}

/** Every inserted value goes through a function, because "$&" in staff text is special to a plain replacement string. */
function renderPublicPage(source, route, page) {
  const { content } = page;
  const seo = seoKeys[route];
  const preload = route === '/products' ? '  <link rel="preload" as="image" type="image/webp" href="/assets/catalog-hero.webp" fetchpriority="high" />\n' : '';
  const labels = Object.fromEntries(Object.entries(navPages).map(([key, path]) => [path, content[key]]));
  return source
    .replace('<script id="home-media-config" type="application/json">{}</script>', () => `<script id="home-media-config" type="application/json">${firstPaintConfig(content)}</script>`)
    .replace(/<title>[^<]*<\/title>/i, () => `<title>${escapeHtml(content[seo.title])}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/i, () => `<meta name="description" content="${escapeHtml(content[seo.description])}" />`)
    .replace('</head>', () => `${preload}  <link rel="canonical" href="https://www.casahijema.com${route}" />\n  ${localBusinessScript(page.values)}\n  </head>`)
    .replace(/(<nav class="(?:desktop|mobile)-nav"[^>]*>)([\s\S]*?)<\/nav>/g, (_, open, links) => `${open}${links.replace(/(<a\b[^>]*\bhref="([^"]*)"[^>]*>)[^<]*<\/a>/g,
      (link, start, path) => Object.hasOwn(labels, path) ? `${start}${escapeHtml(labels[path])}</a>` : link)}</nav>`)
    .replace(/<!--casa-noscript-->[\s\S]*?<!--\/casa-noscript-->/, () => noscriptPage(route, page));
}
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

function fileFor(pathname) {
  const route = pathname.replace(/\/$/, '') || '/';
  const relative = pageRoutes.has(route) ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = resolve(root, relative);
  return file === root || file.startsWith(root + sep) ? file : null;
}

function byteRange(value, size) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return false;
  let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  let end = match[2] && match[1] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) return false;
  end = Math.min(end, size - 1);
  return { start, end };
}

function acceptsGzip(value) {
  return String(value || '').split(',').some(part => {
    const [encoding, ...parameters] = part.trim().split(';');
    return encoding.trim().toLowerCase() === 'gzip'
      && !parameters.some(parameter => /^q\s*=\s*0(?:\.0*)?$/i.test(parameter.trim()));
  });
}

const compressible = new Set(['.css', '.html', '.js', '.json', '.svg']);

const server = createServer(async (request, response) => {
  let pathname;
  let url;
  try {
    url = new URL(request.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }

  if (pathname.includes('\\') || pathname.includes('\0')) {
    response.writeHead(400).end();
    return;
  }

  if (recoveryInspection && pathname.startsWith('/api/') && !['GET', 'HEAD'].includes(request.method)
    && !['/api/admin/login', '/api/admin/logout', '/api/admin/change-password', '/api/admin/export'].includes(pathname)
    && !(request.method === 'POST' && /^\/api\/admin\/orders\/\d+\/reconcile-payment$/.test(pathname))) {
    response.writeHead(423, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ error: { code: 'RECOVERY_INSPECTION_ONLY', message: 'This restored copy is for local inspection. Public and business changes are paused.' } }));
    return;
  }

  if (pathname.startsWith('/api/')) {
    await handleApi(request, response, url);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const routePath = pathname.replace(/\/$/, '') || '/';
  const privatePage = ['/admin', '/super-admin', '/order-payment', '/order-status'].includes(routePath);
  const file = fileFor(pathname);
  if (!file) {
    response.writeHead(403).end();
    return;
  }

  let metadata;
  try {
    metadata = await stat(file);
    if (!metadata.isFile()) throw new Error('Not a file');
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }

  if (Object.hasOwn(seoKeys, routePath)) {
    const html = renderPublicPage(await readFile(file, 'utf8'), routePath, await publicPage());
    const body = Buffer.from(html, 'utf8');
    const range = byteRange(request.headers.range, body.length);
    if (range === false) {
      response.writeHead(416, { 'Content-Range': `bytes */${body.length}` }).end();
      return;
    }
    const compressed = !range && acceptsGzip(request.headers['accept-encoding']);
    const payload = compressed ? gzipSync(body) : body.subarray(range?.start ?? 0, (range?.end ?? body.length - 1) + 1);
    response.writeHead(range ? 206 : 200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': String(payload.length),
      'Cache-Control': 'no-cache',
      'Accept-Ranges': 'bytes',
      Vary: 'Accept-Encoding',
      ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
      ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${body.length}` } : {}),
      ...(url.searchParams.has('service-facts-preview') ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' } : {}),
    });
    response.end(request.method === 'HEAD' ? undefined : payload);
    return;
  }

  const range = byteRange(request.headers.range, metadata.size);
  if (range === false) {
    response.writeHead(416, { 'Content-Range': `bytes */${metadata.size}` }).end();
    return;
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? metadata.size - 1;
  const compressed = !range && metadata.size > 1024 && compressible.has(extname(file).toLowerCase())
    && acceptsGzip(request.headers['accept-encoding']);
  const headers = {
    'Accept-Ranges': 'bytes',
    ...(compressible.has(extname(file).toLowerCase()) ? { Vary: 'Accept-Encoding' } : {}),
    ...(compressed ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': String(end - start + 1) }),
    'Content-Type': mimeTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': extname(file).toLowerCase() === '.html' ? 'no-cache' : 'public, max-age=3600',
    ...(['/order-payment', '/order-status'].includes(routePath) ? { 'Referrer-Policy': 'no-referrer' } : {}),
    ...(privatePage ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' } : {}),
  };
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${metadata.size}`;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  if (compressed) pipeline(createReadStream(file), createGzip(), response, () => { if (!response.writableEnded) response.destroy(); });
  else createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response);
});

const port = Number(process.env.PORT ?? 3000);
// A restored database must be inspected without opening public routes or workers.
if (recoveryInspection && !databaseConfigured()) throw new Error('Recovery inspection requires a configured local restored database.');
if (databaseConfigured()) await readyDb();
server.listen(port, recoveryInspection ? '127.0.0.1' : '0.0.0.0', () => {
  console.log(`Casa Hijama listening on ${port}`);
  if (!recoveryInspection) {
    startAdminLoginLimitCleanup(readyDb);
    startOutboxWorker(readyDb);
    startQuoteDeliveryWorker(readyDb);
    startTestPaymentWorker(readyDb);
  }
});
