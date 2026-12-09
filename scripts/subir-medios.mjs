// Sube media/sitio/* al bucket R2 "netpack-media" (carpeta sitio/).
// Uso: node scripts/subir-medios.mjs --remote | --local
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const where = process.argv.includes('--local') ? '--local' : '--remote';
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm' };
const dir = new URL('../media/sitio/', import.meta.url);

for (const name of readdirSync(dir)) {
  const type = TYPES[name.split('.').pop().toLowerCase()];
  if (!type) continue;
  console.log(`sitio/${name} (${where.slice(2)})`);
  execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `netpack-media/sitio/${name}`,
    '--file', `media/sitio/${name}`, '--content-type', type, where],
    { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
}
