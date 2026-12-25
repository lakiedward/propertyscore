import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LOCALES_DIR = join(import.meta.dirname, '..', 'src', 'i18n', 'locales');
const PLACEHOLDER = /\[[^\]"]+\]/g;

const found = new Map<string, Set<string>>();

for (const locale of readdirSync(LOCALES_DIR)) {
  for (const file of readdirSync(join(LOCALES_DIR, locale))) {
    const strings: string[] = [];
    JSON.parse(readFileSync(join(LOCALES_DIR, locale, file), 'utf8'), (_key, value: unknown) => {
      if (typeof value === 'string') strings.push(value);
      return value;
    });
    for (const [placeholder] of strings.join('\n').matchAll(PLACEHOLDER)) {
      const files = found.get(placeholder) ?? new Set<string>();
      found.set(placeholder, files.add(`${locale}/${file}`));
    }
  }
}

if (found.size > 0) {
  console.error(`Not ready to publish: ${String(found.size)} values are still missing:`);
  for (const [placeholder, files] of found) {
    console.error(`  - ${placeholder} in ${[...files].join(', ')}`);
  }
  process.exit(1);
}

console.log('Legal texts are complete');
