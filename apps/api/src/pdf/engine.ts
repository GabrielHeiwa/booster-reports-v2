export type EngineName = 'fagus' | 'chromium';

export interface EngineResult {
  pdf: Uint8Array;
  /** `null` quando o motor não informa. */
  pages: number | null;
}

/** Todo motor recebe HTML e devolve PDF. Trocar de motor não muda o resto do sistema. */
export interface PdfEngine {
  readonly name: EngineName;
  render(html: string, timeLimit: number): Promise<EngineResult>;
  close(): Promise<void>;
}

export type FailureReason = 'time' | 'memory' | 'crash' | 'document';

export class EngineError extends Error {
  constructor(
    readonly reason: FailureReason,
    message: string,
  ) {
    super(message);
  }
}
