import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

// Only insert missing products. Existing names, prices and other fields stay intact.
const items = [
  [
    "Agua de rosas Handaiyan 120ml con ácido hialuronico",
    7,
    "Cuidado facial",
    "Agua de rosas Handaiyan 120ml -con ácido hialuronico 7.00.jpeg"
  ],
  [
    "Bálsamos para labios fresita doble",
    3,
    "Labiales",
    "Bálsamos para labios fresita doble S 3.00.jpeg"
  ],
  [
    "Crema aclarante para zonas oscuras del cuerpo 30ml",
    15,
    "Accesorios",
    "Crema aclarante para zonas oscuras del cuerpo -30ml 15.00.jpeg"
  ],
  [
    "Esmalte de uñas Admiss",
    6,
    "Uñas",
    "Esmalte de uñas Admiss S 6.00.jpeg"
  ],
  [
    "Ganchos para bebé",
    7,
    "Accesorios",
    "Ganchos para bebé S 7.00.jpeg"
  ],
  [
    "Labial en barra matte Choco kiss Karité",
    7,
    "Labiales",
    "Labial en barra matte Choco kiss Karité  7.00.jpeg"
  ],
  [
    "Lip gloss con llavero unicornio",
    6,
    "Labiales",
    "Lip gloss con llavero unicornio S 6.00.jpeg"
  ],
  [
    "Lip gloss con ph",
    7,
    "Labiales",
    "Lip gloss con ph S 7.00.jpeg"
  ],
  [
    "Papel tissue",
    1,
    "Accesorios",
    "Papel tissue S 1.00.jpeg"
  ],
  [
    "Perfumes de hombre 100ml",
    30,
    "Perfumes",
    "Perfumes de hombre 100ml S 30.00.jpeg"
  ],
  [
    "Serum facial de niacinamida 30ml",
    10,
    "Cuidado facial",
    "Serum facial de niacinamida 30ml S 10.00.jpeg"
  ],
  [
    "Set de 10 brochas para maquillaje",
    10,
    "Brochas",
    "Set de 10 brochas para maquillaje S 10.00.jpeg"
  ],
  [
    "Toallitas húmedas Tuinies Hello Kitty 8und",
    1.2,
    "Accesorios",
    "Toallitas húmedas Tuinies Hello Kitty 8und S 1.20.jpeg"
  ]
];
const config = await fs.readFile(new URL('../supabase-config.js', import.meta.url), 'utf8');
const url = config.match(/url: "([^"]+)"/)[1];
const apikey = config.match(/publishableKey: "([^"]+)"/)[1];
const slugify = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
let token;
async function request(path, options = {}, authenticated = true) {
  const response = await fetch(url + path, { ...options, headers: { apikey, ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: HTTP ${response.status}`);
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
const json = body => ({ headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(body) });
try {
  if (!process.env.AITANA_SUPABASE_ADMIN_EMAIL || !process.env.AITANA_SUPABASE_ADMIN_PASSWORD) throw new Error('Faltan credenciales de administración');
  const session = await request('/auth/v1/token?grant_type=password', { method: 'POST', ...json({ email: process.env.AITANA_SUPABASE_ADMIN_EMAIL, password: process.env.AITANA_SUPABASE_ADMIN_PASSWORD }) });
  token = session.access_token;
  const before = await request('/rest/v1/products?select=*&order=id');
  const planned = [];
  for (const [name, price, category, photo, existingSlug] of items) {
    const slug = existingSlug || slugify(name);
    const matches = before.filter(p => p.slug === slug || slugify(p.name) === slugify(name));
    assert(matches.length <= 1, `Duplicado: ${name}`);
    if (matches.length) {
      assert.equal(Number(matches[0].price), price, `Precio existente distinto: ${name}`);
      assert.equal(matches[0].is_active, true, `Producto existente inactivo: ${name}`);
    } else {
      assert(photo, `No se encontró el producto existente: ${name}`);
      planned.push({ name, price, category, slug, bytes: await fs.readFile(new URL(`../img/${photo}`, import.meta.url)) });
    }
  }
  console.log(`Existentes: ${before.length}. Nuevos: ${planned.length}.`);
  if (!process.argv.includes('--apply')) {
    console.log('Validación previa correcta. Usa --apply para incorporar los productos.');
  } else {
    const maxOrder = Math.max(0, ...before.map(p => Number(p.sort_order) || 0));
    for (const [index, item] of planned.entries()) {
      const { name, price, category, slug, bytes } = item;
      const id = crypto.randomUUID();
      const storagePath = `${id}/2026-11-28-${slug}.jpeg`;
      await request(`/storage/v1/object/product-images/${storagePath}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes });
      await request('/rest/v1/products', { method: 'POST', ...json({ id, name, price, category, slug, stock_quantity: null, compare_at_price: null, is_active: false, is_new: false, is_featured: false, priority_recent: false, is_restock: false, sort_order: maxOrder + index + 1 }) });
      await request('/rest/v1/product_images', { method: 'POST', ...json({ product_id: id, storage_path: storagePath, alt_text: name, is_primary: true, sort_order: 0 }) });
      await request(`/rest/v1/products?id=eq.${id}`, { method: 'PATCH', ...json({ is_active: true }) });
      console.log(`AGREGADO: ${name} — S/ ${price.toFixed(2)}`);
    }
    const after = await request('/rest/v1/products?select=*&order=id');
    for (const original of before) assert.deepEqual(after.find(p => p.id === original.id), original, `Producto existente modificado: ${original.name}`);
    assert.equal(after.length, before.length + planned.length);
    const visible = await request('/rest/v1/products?select=*&is_active=eq.true', {}, false);
    for (const [name, price, , , alias] of items) {
      const matches = visible.filter(p => p.slug === (alias || slugify(name)));
      assert.equal(matches.length, 1, name);
      assert.equal(Number(matches[0].price), price, name);
      const images = await request(`/rest/v1/product_images?product_id=eq.${matches[0].id}&is_primary=eq.true&select=storage_path`, {}, false);
      assert.equal(images.length, 1, `Imagen: ${name}`);
      const response = await fetch(`${url}/storage/v1/object/public/product-images/${images[0].storage_path}`);
      assert(response.ok && response.headers.get('content-type')?.startsWith('image/'), `Imagen pública: ${name}`);
      await response.arrayBuffer();
      console.log(`VERIFICADO: ${name} — S/ ${price.toFixed(2)}`);
    }
    console.log('13 productos verificados; todos los registros anteriores permanecen intactos.');
  }
} finally {
  if (token) await request('/auth/v1/logout?scope=local', { method: 'POST' });
}
