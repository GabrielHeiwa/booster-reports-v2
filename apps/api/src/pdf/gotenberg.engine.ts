import { openAsBlob } from 'node:fs';
import { join } from 'node:path';
import { FONT_FILES } from '@booster/core';
import { EngineError, type EngineResult, type PdfEngine } from './engine.js';

/** Chromium, dentro do Gotenberg. Mais lento, porém o mais compatível: é a reserva. */
export class GotenbergEngine implements PdfEngine {
  readonly name = 'chromium';

  constructor(private readonly options: { url: string; reportFonts: string }) {}

  async render(html: string, timeLimit: number): Promise<EngineResult> {
    const form = new FormData();
    form.append('files', new Blob([html], { type: 'text/html' }), 'index.html');
    for (const file of FONT_FILES) form.append('files', await openAsBlob(join(this.options.reportFonts, file)), file);
    form.append('preferCssPageSize', 'true');
    form.append('printBackground', 'true');

    let response: Response;
    let pdf: Uint8Array;
    try {
      response = await fetch(new URL('/forms/chromium/convert/html', this.options.url), {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(timeLimit),
      });
      pdf = new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new EngineError(timedOut ? 'time' : 'crash', `O Chromium não respondeu: ${String(error)}`);
    }
    if (!response.ok) {
      const reason = response.status === 503 ? 'time' : response.status < 500 ? 'document' : 'crash';
      throw new EngineError(reason, `O Chromium respondeu ${response.status}`);
    }
    return { pdf, pages: countPages(pdf) };
  }

  async close(): Promise<void> {}
}

/** O Gotenberg não informa as páginas, mas o Chromium grava cada uma como um objeto legível. */
function countPages(pdf: Uint8Array): number | null {
  const found = Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength)
    .toString('latin1')
    .match(/\/Type\s*\/Page\b/g);
  return found ? found.length : null;
}
