import { describe, expect, it } from 'vitest';
import en from './en.json';
import id from './id.json';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('i18n catalogs', () => {
  it('keeps identical key sets between English and Indonesian locales', () => {
    const enKeys = collectKeys(en);
    const idKeys = collectKeys(id);
    expect(idKeys).toEqual(enKeys);
  });
});
