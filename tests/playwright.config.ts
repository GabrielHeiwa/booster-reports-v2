import { defineConfig, devices } from '@playwright/test';

/** Roda contra o sistema no ar (`docker compose up`). O README explica como soltar os limites para o teste. */
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  reporter: 'list',
  // A fila e os limites são do sistema inteiro: um teste por vez.
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1366, height: 768 },
    baseURL: process.env['BOOSTER_URL'] ?? 'http://localhost:8088',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
});
