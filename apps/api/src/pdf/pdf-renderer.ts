import { Logger } from '@nestjs/common';
import { EngineError, type EngineName, type EngineResult, type FailureReason, type PdfEngine } from './engine.js';

export interface RenderedPdf extends EngineResult {
  engine: EngineName;
  ms: number;
  /** Preenchido quando o motor principal falhou e a reserva resolveu. */
  fallback?: FailureReason;
}

/** 10 s mais 2 s a cada mil linhas: folgado para o normal, curto para um documento travado. */
export const mainTimeLimit = (rows: number): number => 10_000 + rows * 2;
const RESERVE_TIME_LIMIT = 60_000;

/** Tenta o motor principal. Se ele falhar ou passar do tempo, o mesmo pedido vai para a reserva. */
export class PdfRenderer {
  private readonly logger = new Logger(PdfRenderer.name);

  constructor(
    private readonly main: PdfEngine,
    private readonly reserve: PdfEngine,
  ) {}

  async render(html: string, rows: number): Promise<RenderedPdf> {
    const start = performance.now();
    const done = (engine: PdfEngine, result: EngineResult) => ({
      ...result,
      engine: engine.name,
      ms: Math.round(performance.now() - start),
    });
    try {
      return done(this.main, await this.main.render(html, mainTimeLimit(rows)));
    } catch (error) {
      this.logger.warn(`${this.main.name} falhou, usando ${this.reserve.name}: ${String(error)}`);
      const result = await this.reserve.render(html, RESERVE_TIME_LIMIT);
      return { ...done(this.reserve, result), fallback: error instanceof EngineError ? error.reason : 'crash' };
    }
  }

  async close(): Promise<void> {
    await Promise.all([this.main.close(), this.reserve.close()]);
  }
}
