import type { Page } from '@playwright/test';
import { blockOf, expect, openTemplate, pane, test } from './support.ts';

/** Textos visíveis com menos contraste do que o mínimo de leitura (4,5, ou 3 nos grandes). */
const faint = (page: Page) =>
  page.evaluate(() => {
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
    const rgba = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { rgb: [r!, g!, b!], alpha: a! / 255 };
    };
    const light = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const behind = (element: Element | null): number[] => {
      if (!element) return [255, 255, 255];
      const { rgb, alpha } = rgba(getComputedStyle(element).backgroundColor);
      return alpha === 1 ? rgb : behind(element.parentElement).map((v, i) => v * (1 - alpha) + rgb[i]! * alpha);
    };
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      const element = walker.currentNode.parentElement!;
      if (!text || !element.checkVisibility({ opacityProperty: true }) || element.closest(':disabled,option,.toast')) continue;
      const { color, fontSize, fontWeight } = getComputedStyle(element);
      const [a, b] = [light(rgba(color).rgb), light(behind(element))].sort((x, y) => y - x);
      const size = parseFloat(fontSize);
      const least = size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700) ? 3 : 4.5;
      const ratio = (a! + 0.05) / (b! + 0.05);
      if (ratio < least) found.add(`${text.slice(0, 30)}: ${ratio.toFixed(2)}`);
    }
    return [...found];
  });

const background = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);

const THEMES = [
  ['light', 'rgb(255, 255, 255)'],
  ['dark', 'rgb(26, 34, 43)'],
] as const;

for (const [colorScheme, sheet] of THEMES) {
  test(`o tema ${colorScheme} segue o computador e dá para ler em todas as telas`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.th .paper').first()).toBeVisible();
    expect(await faint(page)).toEqual([]);
    expect(await background(page, '.th .paper')).toBe(sheet);

    for (const template of ['Romaneio de carga', 'Contracheque', 'Vendas com subtotais', 'Resumo gerencial']) {
      await openTemplate(page, template);
      expect(await background(page, '.desk .paper')).toBe(sheet);
      expect(await faint(page), template).toEqual([]);
    }
    // Todas as cores prontas servem de título e de cabeçalho da tabela.
    await openTemplate(page, 'Romaneio de carga');
    const colors = pane(page, 'Ajustes').locator('.sw button');
    for (let i = 0; i < (await colors.count()); i++) {
      await colors.nth(i).click();
      expect(await faint(page), `cor ${i + 1}`).toEqual([]);
    }
    await blockOf(page, 'Tabela').click();
    expect(await faint(page)).toEqual([]);

    await page.goto('/#/fila');
    await expect(page.locator('.wk li').first()).toBeVisible();
    expect(await faint(page)).toEqual([]);
  });
}

test('troca de tema sem recarregar, e o PDF continua claro', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openTemplate(page, 'Romaneio de carga');
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background(page, '.desk .paper')).toBe('rgb(26, 34, 43)');
  expect(await background(page, 'body')).toBe('rgb(18, 24, 31)');

  await page.getByRole('button', { name: 'Ver PDF' }).click();
  await expect(page.getByRole('link', { name: 'Baixar PDF' })).toBeVisible({ timeout: 30_000 });
  const corner = () =>
    page
      .locator('canvas.sheet')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => [...canvas.getContext('2d')!.getImageData(4, 4, 1, 1).data]);
  await expect.poll(corner).toEqual([255, 255, 255, 255]);
  expect(await faint(page)).toEqual([]);
});
