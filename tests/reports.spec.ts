import { randomUUID } from 'node:crypto';
import { sampleRomaneio } from '@booster/core';
import { expect, json, openTemplate, seePdf, sql, test } from './support.ts';

const origin = process.env['BOOSTER_URL'] ?? 'http://localhost:8088';
const headers = { Origin: origin };

interface Pdf {
  id: string;
  status: string;
}

test('salva sem login, altera, abre em outro navegador e exclui', async ({ page, browser }) => {
  // O banco é o de quem usa a máquina: o teste só mexe no relatório que criou.
  const name = `Teste ${randomUUID()}`;
  const state = page.locator('.top .state');
  await openTemplate(page, 'Romaneio de carga');
  await expect(state).toHaveText('Rascunho neste navegador');
  await page.getByLabel('Nome do relatório').fill(name);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(state).toHaveText('Salvo');
  await page.getByLabel('Nome do relatório').fill(`${name} B`);
  await expect(state).toHaveText('Mudanças não salvas');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(state).toHaveText('Salvo');

  const other = await browser.newContext({ baseURL: origin });
  const second = await other.newPage();
  await second.goto('/#/meus');
  const saved = second.locator('.saved li', { hasText: name });
  await expect(saved).toHaveCount(1);
  await second.getByRole('button', { name: `Abrir ${name} B` }).click();
  await expect(second.getByLabel('Nome do relatório')).toHaveValue(`${name} B`);
  await expect(second.locator('.top .state')).toHaveText('Salvo');

  const remove = async () => {
    await second.goto('/#/meus');
    await second.reload();
    await saved.getByRole('button', { name: /^Excluir/ }).click();
    await saved.getByRole('button', { name: 'Excluir de vez' }).click();
    await expect(saved).toHaveCount(0);
  };
  await remove();

  // Excluído em outro lugar: salvar de novo cria outro, sem perder o trabalho.
  await page.getByLabel('Nome do relatório').fill(`${name} C`);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(state).toHaveText('Salvo');
  await remove();
  await other.close();
});

test('nada sai desta máquina, do modelo ao PDF', async ({ page, context }) => {
  const outside: string[] = [];
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (!['blob:', 'data:'].includes(url.protocol) && url.origin !== origin) outside.push(request.url());
  });
  await openTemplate(page, 'Romaneio de carga');
  await seePdf(page);
  await page.goto('/#/meus');
  await expect(page.getByRole('heading', { name: 'Relatórios salvos' })).toBeVisible();
  await page.goto('/#/fila');
  await expect(page.locator('.wk li')).toHaveCount(2);
  expect(outside).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test('não há limite de PDFs, e pedir o mesmo relatório devolve o mesmo arquivo', async ({ request }) => {
  const ask = async (data: unknown) => json<Pdf>(await request.post('/api/pdfs', { headers, data }));
  const run = randomUUID();
  const reports = Array.from({ length: 25 }, (_, i) => sampleRomaneio(2, `${run}-${i}`));
  const ids: string[] = [];
  for (const report of reports) ids.push((await ask(report)).id);
  expect(new Set(ids).size).toBe(25);
  expect((await ask(reports[0])).id).toBe(ids[0]);
});

test('o PDF vencido não abre mais', async ({ request }) => {
  const data = sampleRomaneio(2, randomUUID());
  const { id } = await json<Pdf>(await request.post('/api/pdfs', { headers, data }));
  expect((await json<Pdf>(await request.get(`/api/pdfs/${id}?wait=20`))).status).toBe('done');
  sql(`UPDATE "Pdf" SET "expiresAt" = now() - interval '1 minute' WHERE id = '${id.replace(/[^\w-]/g, '')}'`);
  expect((await request.get(`/api/pdfs/${id}`)).status()).toBe(410);
  expect((await request.get(`/api/pdfs/${id}/file`)).status()).toBe(410);
});

test('o servidor recusa outro site e dados que não deve aceitar', async ({ request }) => {
  const report = sampleRomaneio(2, '1');
  const post = (data: unknown, extra: Record<string, string> = headers) => request.post('/api/pdfs', { headers: extra, data });
  expect((await post(report, { Origin: 'https://outro-site.example' })).status()).toBe(403);
  expect((await post(report, {})).status()).toBe(403);
  // Um site de fora pode apontar o próprio nome para esta máquina e tentar ler os relatórios.
  expect((await request.get('/api/reports', { headers: { Host: 'outro-site.example:8088' } })).status()).toBe(403);
  expect((await post({})).status()).toBe(400);
  expect((await post({ ...report, doc: { ...report.doc, color: 'red;background:url(http://x)' } })).status()).toBe(400);
  const logo = { id: 'x', type: 'image', props: { src: 'http://169.254.169.254/', width: 40 } };
  expect((await post({ ...report, doc: { ...report.doc, blocks: [logo] } })).status()).toBe(400);
  expect((await post({ ...report, data: sampleRomaneio(10_001, '1').data })).status()).toBe(400);
});
