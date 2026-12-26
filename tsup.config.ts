import { defineConfig } from 'tsup';
import { copyFileSync, mkdirSync, readdirSync } from 'fs';

export default defineConfig({
  entry: ['src/content_script.ts', 'src/popup.ts', 'src/background.ts'],
  outDir: 'dist',
  format: ['iife'],
  noExternal: [/.*/],
  clean: true,
  minify: false,
  onSuccess: async () => {
    mkdirSync('dist', { recursive: true });
    copyFileSync('src/styles.css', 'dist/styles.css');
    copyFileSync('src/popup.html', 'dist/popup.html');
    // Toolbar, extensions page and bid alert notifications; the SVG sources stay out of the package.
    mkdirSync('dist/icons', { recursive: true });
    for (const file of readdirSync('src/icons').filter(f => f.endsWith('.png'))) copyFileSync(`src/icons/${file}`, `dist/icons/${file}`);
    console.log('Copied styles.css → dist/styles.css');
    console.log('Copied popup.html → dist/popup.html');
  },
});
