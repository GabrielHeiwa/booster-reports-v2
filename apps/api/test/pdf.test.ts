import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { EngineError, type PdfEngine } from '../src/pdf/engine.js';
import { FagusEngine } from '../src/pdf/fagus.engine.js';
import { mainTimeLimit, PdfRenderer } from '../src/pdf/pdf-renderer.js';

const here = dirname(fileURLToPath(import.meta.url));
const text = (pdf: Uint8Array) => Buffer.from(pdf).toString();

describe('conversa com o Fagus', () => {
  let engine: FagusEngine;
  const folder = mkdtempSync(join(tmpdir(), 'booster-'));
  const binary = join(folder, 'fagus');
  beforeAll(() => {
    process.env['SEGREDO'] = 'não pode chegar no motor';
    // O motor nasce sem variáveis de ambiente, então o caminho do Node precisa ir completo.
    writeFileSync(binary, `#!/bin/sh\nexec '${process.execPath}' '${join(here, 'fake-fagus.mjs')}'\n`, { mode: 0o755 });
  });
  afterAll(() => rmSync(folder, { recursive: true }));
  const start = () =>
    (engine = new FagusEngine({
      binary,
      fontDir: '/tmp',
      reportFonts: join(here, '../../../packages/core/fonts'),
    }));
  afterEach(() => engine.close());

  it('usa o mesmo processo em vários documentos e não passa segredo para ele', async () => {
    start();
    const first = await engine.render('oi', 1_000);
    const second = await engine.render('oi', 1_000);
    expect(first.pages).toBe(2);
    expect(text(first.pdf)).toMatch(/^%PDF \d+ false$/);
    expect(text(second.pdf)).toBe(text(first.pdf));
    expect(await engine.sandbox()).toBe('on');
  });

  it.each([
    ['caia', 'crash'],
    ['lixo', 'crash'],
    ['recuse', 'memory'],
  ])('com "%s", avisa o motivo e o próximo documento funciona', async (html, reason) => {
    start();
    await expect(engine.render(html, 1_000)).rejects.toMatchObject({ reason });
    expect((await engine.render('oi', 1_000)).pages).toBe(2);
  });

  it('encerra o processo que travou', async () => {
    start();
    await expect(engine.render('trave', 50)).rejects.toMatchObject({ reason: 'time' });
    expect((await engine.render('oi', 1_000)).pages).toBe(2);
  });

  it('avisa quando o programa não existe', async () => {
    engine = new FagusEngine({ binary: '/nao/existe', fontDir: '/tmp', reportFonts: join(here, '../../../packages/core/fonts') });
    await expect(engine.render('oi', 1_000)).rejects.toMatchObject({ reason: 'crash' });
  });
});

describe('motor reserva', () => {
  const fake = (name: PdfEngine['name'], render: PdfEngine['render']) => ({ name, render: vi.fn(render), close: vi.fn() });
  const works = () => Promise.resolve({ pdf: new Uint8Array([1]), pages: 1 });
  beforeAll(() => Logger.overrideLogger(false));

  it('fica parado enquanto o principal funciona', async () => {
    const reserve = fake('chromium', works);
    const result = await new PdfRenderer(fake('fagus', works), reserve).render('<p>', 10);
    expect(result).toMatchObject({ engine: 'fagus', pages: 1 });
    expect(result.fallback).toBeUndefined();
    expect(reserve.render).not.toHaveBeenCalled();
  });

  it('recebe o mesmo documento quando o principal falha', async () => {
    const main = fake('fagus', () => Promise.reject(new EngineError('time', 'demorou')));
    const reserve = fake('chromium', works);
    const result = await new PdfRenderer(main, reserve).render('<p>', 10);
    expect(result).toMatchObject({ engine: 'chromium', fallback: 'time' });
    expect(reserve.render).toHaveBeenCalledWith('<p>', expect.any(Number));
  });

  it('repassa o erro quando os dois falham', async () => {
    const fails = () => Promise.reject(new EngineError('document', 'documento ruim'));
    const renderer = new PdfRenderer(fake('fagus', fails), fake('chromium', fails));
    await expect(renderer.render('<p>', 10)).rejects.toThrow('documento ruim');
  });

  it('dá mais tempo para documento maior', () => {
    expect(mainTimeLimit(10_000)).toBe(30_000);
    expect(mainTimeLimit(0)).toBe(10_000);
  });
});
