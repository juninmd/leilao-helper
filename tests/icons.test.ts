import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'manifest.json'), 'utf8'));

/** Width and height from the PNG header (IHDR). */
function pngSize(file: string): [number, number] {
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('extension icons', () => {
  const declared: [string, string][] = [...Object.entries<string>(manifest.icons ?? {}), ...Object.entries<string>(manifest.action.default_icon ?? {})];

  it('declares the sizes Chrome and Firefox ask for', () => {
    expect(Object.keys(manifest.icons ?? {})).toEqual(['16', '32', '48', '128']);
    expect(Object.keys(manifest.action.default_icon ?? {})).toEqual(['16', '32']);
  });

  it.each(declared)('the %s px icon is drawn at that size, not scaled', (size, path) => {
    const source = resolve(ROOT, path.replace('dist/', 'src/'));
    expect(existsSync(source)).toBe(true);
    expect(pngSize(source)).toEqual([Number(size), Number(size)]);
  });
});
