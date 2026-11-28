import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';

const root = resolve('dist');
const originals = JSON.parse(await readFile('products.json', 'utf8'));
const products = originals.map(product => product.id === 3 ? { ...product, stockQuantity: 0 } : product);
products.push({ id: 9001, name: 'Fixture Wellness Oil', cat: 'oils', desc: 'A new active product added through the CMS.', price: 75, priceLabel: 'R75', image: '/assets/product-23.jpg', stockStatus: 'available', stockQuantity: 2, active: true, featured: false });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
createServer(async (request, response) => {
  if (request.url === '/api/catalog') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: { products } }));
    return;
  }
  if (request.url === '/api/orders/quote') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: { items: [{ lineTotal: 75 }], knownSubtotal: 75, hasUnknownPrices: false, caveat: 'Fixture quote only' } }));
    return;
  }
  const pathname = decodeURIComponent(request.url.split('?')[0]);
  const path = pathname.startsWith('/assets/') ? resolve(root, `.${pathname}`) : resolve(root, 'index.html');
  if (!path.startsWith(root)) { response.writeHead(403).end(); return; }
  try {
    const data = await readFile(path);
    response.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
    response.end(data);
  } catch { response.writeHead(404).end(); }
}).listen(4181, '127.0.0.1', () => console.log('Shop fixture at http://127.0.0.1:4181/products'));
