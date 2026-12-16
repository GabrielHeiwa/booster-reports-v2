import { sampleRomaneio } from '@booster/core';
import { type Account, createAccount, deleteAccount, enter, expect, json, openTemplate, sql, test } from './support.ts';

const origin = process.env['BOOSTER_URL'] ?? 'http://localhost:8088';
const headers = { Origin: origin };

interface Pdf {
  id: string;
  status: string;
}

test.describe('conta', () => {
  let ana: Account;
  let bruno: Account;
  test.beforeAll(() => {
    ana = createAccount('Ana Teste');
    bruno = createAccount('Bruno Teste');
  });
  test.afterAll(() => {
    deleteAccount(ana);
    deleteAccount(bruno);
  });

  test('salva, altera, abre em outro navegador e exclui', async ({ page, context, browser }) => {
    await enter(context, ana);
    await openTemplate(page, 'Romaneio de carga');
    await page.getByLabel('Nome do relatório').fill('Romaneio da Ana');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('.top .state')).toHaveText('Salvo');
    await page.getByLabel('Nome do relatório').fill('Romaneio da Ana 2');
    await expect(page.locator('.top .state')).toHaveText('Mudanças não salvas');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('.top .state')).toHaveText('Salvo');

    const other = await browser.newContext({ baseURL: origin });
    await enter(other, ana);
    const second = await other.newPage();
    await second.goto('/#/meus');
    await expect(second.locator('.saved li')).toHaveCount(1);
    await second.getByRole('button', { name: 'Abrir Romaneio da Ana 2' }).click();
    await expect(second.getByLabel('Nome do relatório')).toHaveValue('Romaneio da Ana 2');
    await expect(second.locator('.top .state')).toHaveText('Salvo');

    await second.goto('/#/meus');
    await second.getByRole('button', { name: 'Excluir Romaneio da Ana 2' }).click();
    await second.getByRole('button', { name: 'Excluir de vez' }).click();
    await expect(second.locator('.saved li')).toHaveCount(0);
    await other.close();

    // Excluído em outro lugar: salvar de novo cria outro, sem perder o trabalho.
    await page.getByLabel('Nome do relatório').fill('Romaneio da Ana 3');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('.top .state')).toHaveText('Salvo');
  });

  test('ninguém abre, muda nem apaga o que é de outra pessoa', async ({ playwright }) => {
    const as = async (account: Account) => {
      const browser = await playwright.chromium.launch();
      const context = await browser.newContext({ baseURL: origin });
      await enter(context, account);
      return context;
    };
    const [owner, stranger] = [await as(ana), await as(bruno)];
    const report = sampleRomaneio(3, '1');
    const { id } = await json<{ id: string }>(await owner.request.post('/api/reports', { headers, data: report }));
    const pdf = await json<Pdf>(await owner.request.post('/api/pdfs', { headers, data: report }));
    expect((await owner.request.get(`/api/pdfs/${pdf.id}?wait=20`)).status()).toBe(200);

    for (const path of [`/api/reports/${id}`, `/api/pdfs/${pdf.id}`, `/api/pdfs/${pdf.id}/file`]) {
      expect((await stranger.request.get(path)).status(), path).toBe(404);
    }
    expect((await stranger.request.put(`/api/reports/${id}`, { headers, data: report })).status()).toBe(404);
    await stranger.request.delete(`/api/reports/${id}`, { headers });
    expect((await owner.request.get(`/api/reports/${id}`)).status()).toBe(200);
    expect(await json<unknown[]>(await stranger.request.get('/api/reports'))).toEqual([]);
    await owner.browser()!.close();
    await stranger.browser()!.close();
  });
});

test('visitante: salvar pede a conta, e o rascunho não se perde', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  await expect(page.locator('.top .state')).toHaveText('Rascunho neste navegador');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('dialog.dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.dialog')).toBeHidden();
  await expect(page.locator('.paper .blk').first()).toBeVisible();
});

test('visitante: o limite por hora segura o sexto PDF e a tela explica', async ({ page }) => {
  await page.goto('/');
  const { limit } = await json<{ limit: { max: number } }>(await page.request.get('/api/session'));
  const reports = Array.from({ length: limit.max + 1 }, (_, i) => sampleRomaneio(2, String(i)));
  for (const data of reports.slice(0, -1)) {
    expect((await page.request.post('/api/pdfs', { headers, data })).ok()).toBe(true);
  }
  // Repetir o mesmo relatório devolve o mesmo arquivo e não gasta o limite.
  expect((await page.request.post('/api/pdfs', { headers, data: reports[0] })).ok()).toBe(true);
  const denied = await page.request.post('/api/pdfs', { headers, data: reports.at(-1) });
  expect(denied.status()).toBe(429);
  expect(await denied.json()).toMatchObject({ code: 'limit' });

  await page.getByRole('button', { name: 'Romaneio de carga' }).click();
  await page.getByRole('button', { name: 'Ver PDF' }).click();
  await expect(page.getByRole('heading', { name: 'O limite de PDFs acabou por agora' })).toBeVisible();
});

test('o PDF vencido não abre mais', async ({ page }) => {
  await page.goto('/');
  const { id } = await json<Pdf>(await page.request.post('/api/pdfs', { headers, data: sampleRomaneio(2, '7') }));
  expect((await json<Pdf>(await page.request.get(`/api/pdfs/${id}?wait=20`))).status).toBe('done');
  sql(`UPDATE "Pdf" SET "expiresAt" = now() - interval '1 minute' WHERE id = '${id.replace(/[^\w-]/g, '')}'`);
  expect((await page.request.get(`/api/pdfs/${id}`)).status()).toBe(410);
  expect((await page.request.get(`/api/pdfs/${id}/file`)).status()).toBe(410);
});

test('o servidor recusa o que não deve aceitar', async ({ request }) => {
  const report = sampleRomaneio(2, '1');
  const post = (data: unknown, extra: Record<string, string> = headers) => request.post('/api/pdfs', { headers: extra, data });
  expect((await post(report, { Origin: 'https://outro-site.example' })).status()).toBe(403);
  expect((await post(report, {})).status()).toBe(403);
  expect((await post({})).status()).toBe(400);
  expect((await post({ ...report, doc: { ...report.doc, color: 'red;background:url(http://x)' } })).status()).toBe(400);
  const logo = { id: 'x', type: 'image', props: { src: 'http://169.254.169.254/', width: 40 } };
  expect((await post({ ...report, doc: { ...report.doc, blocks: [logo] } })).status()).toBe(400);
  expect((await post({ ...report, data: sampleRomaneio(10_001, '1').data })).status()).toBe(400);
  expect((await request.get('/api/reports')).status()).toBe(401);
});
