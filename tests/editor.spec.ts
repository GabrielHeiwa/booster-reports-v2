import { blockOf, blocks, expect, openTemplate, pane, seePdf, test, upload } from './support.ts';

// Como sai do Excel no Brasil: ponto e vírgula, acento em Latin-1 e nomes de coluna próprios.
const SHEET = Buffer.from(
  `Cidade;Nº do pedido;Razão social;Logradouro;Qtd volumes;Peso bruto;Motorista
Niterói;A-1;Armazém São João;Rua Um, 10;4;1.250,5;João Teste
Niterói;A-2;Pão & Cia <Centro>;Rua Dois, 20;6;49,5;João Teste
Petrópolis;A-3;Óptica Visão;Rua Três, 30;10;700;João Teste
`,
  'latin1',
);

test('monta um romaneio com a própria planilha e baixa o PDF', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  await upload(page, 'entregas.csv', SHEET);
  const data = pane(page, 'Dados e blocos');
  await expect(data.getByRole('heading', { name: 'Confira as colunas' })).toBeVisible();
  for (const [field, column] of [
    ['Destino', 'Cidade'],
    ['Pedido', 'Nº do pedido'],
    ['Cliente', 'Razão social'],
    ['Endereço', 'Logradouro'],
    ['Volumes', 'Qtd volumes'],
    ['Peso', 'Peso bruto'],
    ['Motorista', 'Motorista'],
  ] as const) {
    await expect(data.locator('label.f', { has: page.locator('.tag', { hasText: new RegExp(`^${field}$`) }) }).getByRole('combobox')).toHaveValue(column);
  }
  await data.getByRole('button', { name: 'Usar esta planilha' }).click();

  const table = blockOf(page, 'Tabela');
  await expect(table).toContainText('Pão & Cia <Centro>');
  await expect(table).toContainText('2.000,0 kg');
  await expect(page.locator('.paper')).toContainText('João Teste');
  await expect(page.locator('.paper')).not.toContainText('Mercado Aurora');

  const pages = await seePdf(page);
  expect(pages).toHaveLength(1);
  for (const text of ['Armazém São João', 'Pão & Cia <Centro>', 'Óptica Visão', '1.300,0 kg', '2.000,0 kg', 'João Teste', 'Página 1 de 1']) {
    expect(pages[0]).toContain(text);
  }
});

test('avisa quando falta uma coluna e o relatório continua funcionando', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  await upload(page, 'curta.csv', 'Cliente,Peso\nLoja A,10\nLoja B,20\n');
  const data = pane(page, 'Dados e blocos');
  await expect(data.getByText('Vai sair do relatório se ficar sem coluna.').first()).toBeVisible();
  await data.getByRole('button', { name: 'Usar esta planilha' }).click();
  await expect(blockOf(page, 'Tabela')).toContainText('30,0 kg');
  await expect(blockOf(page, 'Tabela')).not.toContainText('Endereço');
  expect((await seePdf(page))[0]).toContain('Loja B');
});

test('aceita JSON e recusa o que não é planilha', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  await upload(page, 'foto.csv', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
  await expect(page.locator('.toast.on')).toBeVisible();
  await expect(pane(page, 'Dados e blocos').getByRole('heading', { name: 'Planilha', exact: true })).toBeVisible();
  await upload(page, 'dados.json', JSON.stringify([{ Cliente: 'Loja JSON', Peso: 12.5 }]));
  await page.getByRole('button', { name: 'Usar esta planilha' }).click();
  await expect(blockOf(page, 'Tabela')).toContainText('Loja JSON');
});

test('coloca um dado no meio do texto, desfaz e refaz', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Romaneio de carga' }).click();
  await blockOf(page, 'Cabeçalho').click();
  const settings = pane(page, 'Ajustes');
  const title = settings.getByLabel('Título', { exact: true });
  await title.fill('Carga de hoje');
  await title.evaluate((input: HTMLInputElement) => input.setSelectionRange(5, 5));
  await settings.getByRole('button', { name: 'Motorista', exact: true }).click();
  await expect(title).toHaveValue('Carga {Motorista} de hoje');
  const header = blockOf(page, 'Cabeçalho');
  await expect(header).toContainText('Carga Carlos Exemplo de hoje');

  const undo = page.getByRole('button', { name: 'Desfazer' });
  while ((await header.textContent())!.includes('Carga Carlos')) await undo.click();
  await expect(header).toContainText('Romaneio de carga');
  await page.getByRole('button', { name: 'Refazer' }).click();
  await expect(header).not.toContainText('Romaneio de carga');
});

test('adiciona, duplica, move, arrasta e exclui blocos', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Começar em branco' }).click();
  await expect(page.getByRole('button', { name: 'Ver PDF' })).toBeDisabled();
  const names = () => blocks(page).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!.split(',')[0]));

  await page.getByRole('button', { name: 'Adicionar o primeiro bloco' }).click();
  await page.locator('.menu').getByRole('button', { name: 'Texto' }).click();
  const palette = pane(page, 'Dados e blocos');
  await palette.getByRole('button', { name: 'Tabela' }).click();
  await palette.getByRole('button', { name: 'Assinatura' }).click();
  await expect.poll(names).toEqual(['Texto', 'Tabela', 'Assinatura']);

  await page.locator('.tools').getByRole('button', { name: 'Subir bloco' }).click();
  await expect.poll(names).toEqual(['Texto', 'Assinatura', 'Tabela']);
  await page.locator('.tools').getByRole('button', { name: 'Duplicar bloco' }).click();
  await expect.poll(names).toEqual(['Texto', 'Assinatura', 'Assinatura', 'Tabela']);
  await page.locator('.tools').getByRole('button', { name: 'Excluir bloco' }).click();
  await expect.poll(names).toEqual(['Texto', 'Assinatura', 'Tabela']);

  await blockOf(page, 'Tabela').click();
  // Na metade de cima do texto: entra antes dele.
  const above = { targetPosition: { x: 60, y: 2 } };
  await page.locator('.tools .grab').dragTo(blockOf(page, 'Texto'), above);
  await expect.poll(names).toEqual(['Tabela', 'Texto', 'Assinatura']);
  await palette.getByRole('button', { name: 'Gráfico' }).dragTo(blockOf(page, 'Texto'), above);
  await expect.poll(names).toEqual(['Tabela', 'Gráfico', 'Texto', 'Assinatura']);
});

test('funciona só com o teclado', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  const before = await blocks(page).count();
  await blockOf(page, 'Tabela').focus();
  const position = async () => blocks(page).evaluateAll((all) => all.findIndex((one) => one.ariaLabel!.startsWith('Tabela')));
  const start = await position();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(position).toBe(start - 1);
  await expect(blockOf(page, 'Tabela')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pane(page, 'Ajustes').locator(':focus')).toHaveCount(1);
  await blockOf(page, 'Tabela').focus();
  await page.keyboard.press('Delete');
  await expect(blocks(page)).toHaveCount(before - 1);
  await page.keyboard.press('Control+z');
  await expect(blocks(page)).toHaveCount(before);
});

test('faz uma conta entre totais e separa uma via por funcionário', async ({ page }) => {
  await openTemplate(page, 'Contracheque');
  await expect(page.locator('.copies')).toContainText('Via 1 de 3');
  const data = pane(page, 'Dados e blocos');
  await data.getByRole('button', { name: 'Nova conta' }).click();
  await data.getByLabel('Nome da conta').fill('Metade');
  await data.getByLabel('Pegar').selectOption('Total de Proventos');
  await data.getByLabel('Fazer').selectOption('-');
  await data.getByRole('combobox', { name: 'Com', exact: true }).selectOption('Total de Descontos');
  await data.getByRole('button', { name: 'Criar conta' }).click();
  await expect(data.locator('li', { hasText: 'Metade' })).toContainText('R$');

  const pages = await seePdf(page);
  expect(pages).toHaveLength(3);
  expect(pages[0]).toContain('Ana Exemplo');
  expect(pages[0]).not.toContain('Bruno Modelo');
  expect(pages[2]).toContain('Carla Amostra');
});

test('o rascunho continua depois de recarregar a página', async ({ page }) => {
  await openTemplate(page, 'Romaneio de carga');
  await page.getByLabel('Nome do relatório').fill('Meu rascunho');
  await page.reload();
  await expect(page.getByLabel('Nome do relatório')).toHaveValue('Meu rascunho');
});

test('cabe no celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await openTemplate(page, 'Romaneio de carga');
  expect(await fits()).toBe(true);
  for (const part of ['Dados', 'Ajustes', 'Folha']) {
    await page.locator('.mob').getByRole('button', { name: part }).click();
    expect(await fits()).toBe(true);
  }
  expect(await seePdf(page)).toHaveLength(1);
  expect(await fits()).toBe(true);
});
