import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type APIResponse, test as base, expect, type Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export { expect };

/** Todo teste falha se a tela escrever um erro no console. */
export const test = base.extend<{ quietConsole: void }>({
  quietConsole: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        // O navegador anota sozinho toda resposta de erro; o que importa é o que a tela mostra.
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const ROOT = join(import.meta.dirname, '..');
export const compose = (...args: string[]): string =>
  execFileSync('docker', ['compose', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
export const sql = (query: string): string =>
  compose('exec', '-T', 'postgres', 'psql', '-U', 'booster', '-Atqc', query).trim();

export const blocks = (page: Page) => page.locator('.paper > .blk');
export const blockOf = (page: Page, name: string) => page.getByRole('group', { name: new RegExp(`^${name}, bloco`) });
export const pane = (page: Page, name: 'Dados e blocos' | 'Ajustes') => page.getByRole('complementary', { name, exact: true });

export async function openTemplate(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name }).first().click();
  await expect(blocks(page).first()).toBeVisible();
}

export async function upload(page: Page, name: string, content: string | Buffer): Promise<void> {
  await page.locator('.pane.l input[type=file]').setInputFiles({
    name,
    mimeType: 'text/plain',
    buffer: typeof content === 'string' ? Buffer.from(content) : content,
  });
}

/** Clica em Ver PDF, baixa o arquivo pela tela e devolve o texto de cada página. */
export async function seePdf(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: 'Ver PDF' }).click();
  const link = page.getByRole('link', { name: 'Baixar PDF' });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas.sheet').first()).toBeVisible();
  const download = page.waitForEvent('download');
  await link.click();
  return pdfText(readFileSync(await (await download).path()));
}

export async function pdfText(file: Uint8Array): Promise<string[]> {
  const loading = getDocument({ data: new Uint8Array(file), verbosity: 0 });
  const document = await loading.promise;
  const pages: string[] = [];
  for (let i = 1; i <= document.numPages; i++) {
    const { items } = await (await document.getPage(i)).getTextContent();
    pages.push(items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' '));
  }
  await loading.destroy();
  return pages;
}

export async function json<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.status()} ${response.url()}`).toBe(true);
  return response.json() as Promise<T>;
}
