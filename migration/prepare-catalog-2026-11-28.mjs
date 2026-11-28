import fs from 'node:fs/promises';
import path from 'node:path';

const source = 'C:/Users/Acer/Downloads/catalogo';
const files = (await fs.readdir(source)).sort();
const items = [];
const seen = new Set();
for (const file of files) {
  const match = file.match(/^(.*?)\s+(?:S\s+)?(\d+\.\d{2})\.jpeg$/i);
  if (!match) throw new Error(`Nombre no reconocido: ${file}`);
  const name = match[1].trim().replace(/\s+-\s*/g, ' ');
  const key = name.toLowerCase();
  if (seen.has(key)) continue;
  seen.add(key);
  const category = /brochas/i.test(name) ? 'Brochas' : /labial|labios|gloss/i.test(name) ? 'Labiales' : /agua de rosas|serum/i.test(name) ? 'Cuidado facial' : /esmalte/i.test(name) ? 'Uñas' : /perfume/i.test(name) ? 'Perfumes' : 'Accesorios';
  await fs.copyFile(path.join(source, file), path.join('img', file));
  items.push([name, Number(match[2]), category, file]);
}
if (items.length !== 13) throw new Error(`Se esperaban 13 productos, se encontraron ${items.length}`);
let script = await fs.readFile('migration/catalog-2026-10-05.mjs', 'utf8');
script = script.replace(/const items = \[[\s\S]*?\];\nconst config/, `const items = ${JSON.stringify(items, null, 2)};\nconst config`)
  .replace('2026-10-05-${slug}', '2026-11-28-${slug}')
  .replace('9 productos verificados', '13 productos verificados');
await fs.writeFile('migration/catalog-2026-11-28.mjs', script);
