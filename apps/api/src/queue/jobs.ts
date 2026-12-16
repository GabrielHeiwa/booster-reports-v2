import type { JobsOptions } from 'bullmq';

export const PDF_QUEUE = 'pdfs';

/** `pdf`: pedido de alguém. `demo`: parte da demonstração da fila, o arquivo é descartado. */
export type PdfJob = { kind: 'pdf'; id: string } | DemoJob;

export interface DemoJob {
  kind: 'demo';
  batch: string;
  /** Posição no lote, ou -1 para o pedido avulso que passa na frente. */
  index: number;
}

/** Número menor sai antes: quem espera na tela passa na frente dos lotes. */
export const PRIORITY = { screen: 1, batch: 10 } as const;

export const JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1_000 },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60, count: 500 },
};

export const demoJobId = (batch: string, index: number): string => `demo-${batch}-${index}`;

export function parseDemoJobId(id: string): { batch: string; index: number } | undefined {
  const match = /^demo-([^-]+)-(\d+)$/.exec(id);
  return match ? { batch: match[1]!, index: Number(match[2]) } : undefined;
}
