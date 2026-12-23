/** Copy committed data JSON into public/data/ for Vite. Never fails if files are missing. */
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'public', 'data');
mkdirSync(out, { recursive: true });
for (const f of ['dataset.json', 'champions.json', 'backtest.json', 'grid-aggregates.json']) {
  const src = join(root, 'data', f);
  if (existsSync(src)) {
    copyFileSync(src, join(out, f));
    console.log(`copy-data: ${f} -> public/data/`);
  } else {
    const stale = join(out, f);
    if (existsSync(stale)) rmSync(stale);
    console.log(`copy-data: data/${f} not found, skipping${existsSync(stale) ? '' : ' (no stale copy in public/data)'}`);
  }
}
