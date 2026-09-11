import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: { outDir: 'dist' },
  // Кабинет ходит в тот же Express API, что и остальной сайт.
  server: { proxy: { '/api': 'http://localhost:3000' } }
});
