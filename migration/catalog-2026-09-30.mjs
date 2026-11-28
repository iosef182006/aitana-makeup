import fs from 'node:fs/promises';

const url = 'https://vbbnjaquoxzcoanzrhuk.supabase.co';
const apikey = 'sb_publishable_yoCQcgYadsQ6NcM5VEkhag_Zt36zRyb';
const items = [
  ['Body splash dup Victoria Secret', 25, 'Perfume', 'Airbody', 1],
  ['Delineador líquido matte 3D a prueba de agua Linda Jhade', 8, 'Ojos', 'Linda Jhade', 2],
  ['Labial líquido matte Nazca Jarusa', 7, 'Labiales', 'Jarusa', 3],
  ['Delineador de labios ultra fino Italia Deluxe', 3.5, 'Labios', 'Italia Deluxe', 'Delineador de labios ultra fino Italia Deluxe.jpeg'],
  ['Base líquida acabado matte Nossa', 8, 'Rostro', 'Nossa', 'Base líquida acabado matte Nossa.jpeg'],
  ['Perfume de mujer 100ml', 28, 'Perfume', null, 'Perfume de mujer 100ml.jpeg'],
];
let token;
async function request(path, options = {}) {
  const response = await fetch(url + path, { ...options, headers: { apikey, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: HTTP ${response.status}`);
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
const json = body => ({ headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(body) });
try {
  if (!process.env.AITANA_SUPABASE_ADMIN_EMAIL || !process.env.AITANA_SUPABASE_ADMIN_PASSWORD) throw new Error('Faltan credenciales de administración');
  const session = await request('/auth/v1/token?grant_type=password', { method: 'POST', ...json({ email: process.env.AITANA_SUPABASE_ADMIN_EMAIL, password: process.env.AITANA_SUPABASE_ADMIN_PASSWORD }) });
  token = session.access_token;
  for (const [name, price, category, brand, photo] of items) {
    const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const existing = await request(`/rest/v1/products?slug=eq.${slug}&select=id,is_active`);
    let product = existing[0];
    if (!product) [product] = await request('/rest/v1/products', { method: 'POST', ...json({ name, slug, price, category, brand, stock_quantity: null, is_active: false, is_new: true }) });
    if (photo !== null) {
      const storagePath = `${product.id}/2026-09-30-${slug}.jpeg`;
      const images = await request(`/rest/v1/product_images?product_id=eq.${product.id}&storage_path=eq.${storagePath}&select=id`);
      if (!images.length) {
        const filename = typeof photo === 'string' ? photo : `WhatsApp Image 2026-09-30 at 11.48.02 AM (${photo}).jpeg`;
        const bytes = await fs.readFile(new URL(`../img/${filename}`, import.meta.url));
        await request(`/storage/v1/object/product-images/${storagePath}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'Cache-Control': 'max-age=3600' }, body: bytes });
        await request('/rest/v1/product_images', { method: 'POST', ...json({ product_id: product.id, storage_path: storagePath, alt_text: name, is_primary: true, sort_order: 0 }) });
      }
      const imageResponse = await fetch(`${url}/storage/v1/object/public/product-images/${storagePath}`);
      if (!imageResponse.ok || !imageResponse.headers.get('content-type')?.startsWith('image/')) throw new Error(`Imagen no disponible: ${name}`);
      await imageResponse.arrayBuffer();
      await request(`/rest/v1/products?id=eq.${product.id}`, { method: 'PATCH', ...json({ price, is_active: true }) });
      console.log(`PUBLICADO: ${name} — S/${price.toFixed(2)}`);
    } else {
      console.log(`BORRADOR SIN FOTO: ${name} — S/${price.toFixed(2)}`);
    }
  }
} finally {
  if (token) await request('/auth/v1/logout?scope=local', { method: 'POST' });
}
