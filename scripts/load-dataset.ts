import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateDataset, type Dataset } from '../src/core/schema';

export function loadDataset(file = join(process.cwd(), 'data', 'dataset.json')): Dataset {
  if (!existsSync(file)) {
    console.error(`No dataset at ${file}. Run \`npm run fetch && npm run normalize\` first (no key needed).`);
    process.exit(1);
  }
  const v = validateDataset(JSON.parse(readFileSync(file, 'utf8')));
  if (!v.ok) {
    console.error('Dataset failed validation:', v.errors.slice(0, 10));
    process.exit(1);
  }
  return v.dataset;
}

export function arg(name: string, argv = process.argv): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : undefined;
}
