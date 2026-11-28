import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const config = await fs.readFile(new URL('../supabase-config.js', import.meta.url), 'utf8');
const url = config.match(/url: "([^"]+)"/)[1];
const apikey = config.match(/publishableKey: "([^"]+)"/)[1];
const items = [
  ['labial-liquido-matte-nazca-jarusa', 'los 12 tonos.jpeg'],
  ['labial-liquido-matte-artskin', 'los tono de mate artskin.jpeg'],
];
let token;
async function request(path, options = {}, authenticated = true) {
  const response = await fetch(url + path, { ...options, headers: { apikey, ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: HTTP ${response.status}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
const json = body => ({ headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(body) });
try {
  assert(process.env.AITANA_SUPABASE_ADMIN_EMAIL && process.env.AITANA_SUPABASE_ADMIN_PASSWORD, 'Faltan credenciales');
  const session = await request('/auth/v1/token?grant_type=password', { method: 'POST', ...json({ email: process.env.AITANA_SUPABASE_ADMIN_EMAIL, password: process.env.AITANA_SUPABASE_ADMIN_PASSWORD }) });
  token = session.access_token;
  const before = await request('/rest/v1/products?select=*&order=id');
  const source = await fs.readFile(new URL('../script.js', import.meta.url), 'utf8');
  const context = vm.createContext({ URL, document: { baseURI: url }, SUPABASE_TONES_IMAGE_ALT: 'tones' });
  for (const name of ['normalizeSupabaseProduct', 'imageIsNonPrimaryTones', 'productoTieneTonos']) {
    vm.runInContext(source.match(new RegExp('^function ' + name + '\\([^]*?^}', 'm'))[0], context);
  }
  for (const [slug, filename] of items) {
    const products = before.filter(p => p.slug === slug);
    assert.equal(products.length, 1, slug);
    const product = products[0];
    const imagePath = `/rest/v1/product_images?product_id=eq.${product.id}&select=*&order=id`;
    const originalImages = await request(imagePath);
    const storagePath = `${product.id}/2026-10-05-tones-${slug}.jpeg`;
    const bytes = await fs.readFile(new URL(`../img/${filename}`, import.meta.url));
    // Compare bytes as well as paths to avoid duplicating an existing tones image.
    let exists = false;
    for (const image of originalImages.filter(i => i.alt_text === 'tones')) {
      const response = await fetch(`${url}/storage/v1/object/public/product-images/${image.storage_path}`);
      assert(response.ok);
      if (Buffer.from(await response.arrayBuffer()).equals(bytes)) exists = true;
    }
    if (!exists) {
      await request(`/storage/v1/object/product-images/${storagePath}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: bytes });
      await request('/rest/v1/product_images', { method: 'POST', ...json({ product_id: product.id, storage_path: storagePath, alt_text: 'tones', is_primary: false, sort_order: Math.max(0, ...originalImages.map(i => Number(i.sort_order) || 0)) + 1 }) });
    }
    const images = await request(imagePath, {}, false);
    for (const original of originalImages) assert.deepEqual(images.find(i => i.id === original.id), original);
    assert.equal(images.length, originalImages.length + (exists ? 0 : 1));
    const client = { storage: { from: () => ({ getPublicUrl: path => ({ data: { publicUrl: `${url}/storage/v1/object/public/product-images/${path}` } }) }) } };
    const normalized = context.normalizeSupabaseProduct(product, images, [], client);
    assert(context.productoTieneTonos(normalized));
    const response = await fetch(normalized.imagenesTonos.at(-1));
    assert(response.ok && response.headers.get('content-type')?.startsWith('image/'));
    await response.arrayBuffer();
    console.log(`VERIFICADO: ${product.name} — imagen de tonos pública y reconocida por Ver tonos.`);
  }
  assert.deepEqual(await request('/rest/v1/products?select=*&order=id'), before);
  console.log('Productos, precios, stock e imágenes anteriores intactos.');
} finally {
  if (token) await request('/auth/v1/logout?scope=local', { method: 'POST' });
}
