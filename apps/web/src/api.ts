import type { ReportInput } from '@booster/core';

export interface Session {
  user: { name: string; email: string; picture: string | null } | null;
  limit: { used: number; max: number; period: 'hour' | 'month' };
  /** `null` quando o servidor não tem o login configurado. */
  googleClientId: string | null;
}

export interface Pdf {
  id: string;
  status: 'waiting' | 'done' | 'failed';
  pages: number | null;
  engine: 'fagus' | 'chromium' | null;
  renderMs: number | null;
  expiresAt: string;
}

export interface SavedReport {
  id: string;
  name: string;
  updatedAt: string;
}

/** Sempre com uma mensagem que pode ir direto para a tela. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** O limite de PDFs acabou: tentar de novo agora não resolve. */
    readonly limit = false,
  ) {
    super(message);
  }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'Sem conexão com o servidor. Confira a internet e tente de novo.');
  }
  if (response.ok) return response;
  if (response.status === 413) throw new ApiError(413, 'O relatório ficou grande demais. Diminua as imagens ou a planilha.');
  const body = (await response.json().catch(() => null)) as { message?: unknown; code?: string } | null;
  if (response.status < 500 && typeof body?.message === 'string') {
    throw new ApiError(response.status, body.message, body.code === 'limit');
  }
  if (response.status === 429) throw new ApiError(429, 'Muitos pedidos seguidos. Espere alguns segundos e tente de novo.');
  throw new ApiError(response.status, 'O servidor não conseguiu responder agora. Tente de novo em instantes.');
}

const json = (method: string, body: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  ...(signal && { signal }),
});
const read = async <T>(response: Promise<Response>): Promise<T> => (await response).json() as Promise<T>;

export const api = {
  session: () => read<Session>(send('session')),
  login: (credential: string) => send('auth/google', json('POST', { credential })),
  logout: () => send('auth/logout', { method: 'POST' }),

  reports: () => read<SavedReport[]>(send('reports')),
  report: (id: string) => read<ReportInput>(send(`reports/${id}`)),
  createReport: (report: ReportInput) => read<SavedReport>(send('reports', json('POST', report))),
  updateReport: (id: string, report: ReportInput) => read<SavedReport>(send(`reports/${id}`, json('PUT', report))),
  deleteReport: (id: string) => send(`reports/${id}`, { method: 'DELETE' }),

  startDemo: () => send('queue/demo', { method: 'POST' }),
  askScreenPdf: () => send('queue/demo/screen', { method: 'POST' }),
  crashWorker: () => send('queue/demo/crash', { method: 'POST' }),

  /** Pede o PDF, espera ficar pronto e baixa. */
  async pdf({ doc, data }: ReportInput, signal: AbortSignal): Promise<{ pdf: Pdf; file: Blob }> {
    let pdf = await read<Pdf>(send('pdfs', json('POST', { doc, data }, signal)));
    while (pdf.status === 'waiting') pdf = await read<Pdf>(send(`pdfs/${pdf.id}?wait=20`, { signal }));
    if (pdf.status === 'failed') {
      throw new ApiError(0, 'Não conseguimos gerar este PDF. Ele não contou no seu limite.');
    }
    return { pdf, file: await (await send(`pdfs/${pdf.id}/file`, { signal })).blob() };
  },
};
