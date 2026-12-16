import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env['BOOSTER_API'] ?? 'http://localhost:8088';

export default defineConfig({
  plugins: [react()],
  // As fontes do relatório são as mesmas do PDF, então saem da mesma pasta.
  publicDir: '../../packages/core/fonts',
  server: { proxy: { '/api': { target: api, headers: { origin: api } } } },
});
