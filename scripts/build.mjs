// Copia src/ a dist/ y genera dist/config.js con las variables de entorno.
// Así ninguna URL ni clave queda escrita en el repositorio.
import { cpSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
cpSync('src', 'dist', { recursive: true, filter: (p) => !p.endsWith('config.js') || p.includes('config.example') });

const config = {
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY || '',
};
writeFileSync('dist/config.js', `window.VENDI_CONFIG = ${JSON.stringify(config)};\n`);
console.log(`VendiAPP: build listo (${config.supabaseUrl ? 'con Supabase' : 'modo demo local'})`);
