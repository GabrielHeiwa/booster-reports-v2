import { compose, expect, openTemplate, seePdf, test } from './support.ts';

test('lote de 100: a tela passa na frente, um gerador cai e nenhum PDF se perde', async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.goto('/#/fila');
  await expect(page.locator('.wk li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Gerar 100 PDFs' }).click();
  const events = page.locator('.ev');
  await expect(events).toContainText('Lote de 100 PDFs entrou na fila');

  await page.getByRole('button', { name: 'Pedir 1 PDF pela tela' }).click();
  await expect(events).toContainText(/PDF pedido na tela saiu em .*, na frente de \d+ do lote/);

  // Uma pessoa de verdade pede um PDF no meio do lote e não espera a fila andar.
  const person = await context.newPage();
  await openTemplate(person, 'Contracheque');
  const start = Date.now();
  expect(await seePdf(person)).toHaveLength(3);
  expect(Date.now() - start).toBeLessThan(5_000);

  await page.getByRole('button', { name: 'Derrubar um gerador' }).click();
  await expect(events).toContainText(/Gerador \d caiu/);
  await expect(events).toContainText('voltou para a fila', { timeout: 60_000 });
  await expect(events).toContainText('sem perder nenhum PDF', { timeout: 120_000 });
  await expect(page.locator('.leg li', { hasText: 'Prontos' }).locator('b')).toHaveText('100');
  await expect(page.locator('.wk li')).toHaveCount(2);
  expect(compose('ps', '--status', 'running', '-q', 'worker').trim().split('\n')).toHaveLength(2);
});
