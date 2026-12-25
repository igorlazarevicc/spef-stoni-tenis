import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Sve (kod, stil i fontovi) završava u jednom HTML fajlu, pa aplikacija radi duplim klikom.
export default defineConfig({
  plugins: [preact(), viteSingleFile()],
  build: { assetsInlineLimit: 100_000_000, target: 'es2021' },
});
