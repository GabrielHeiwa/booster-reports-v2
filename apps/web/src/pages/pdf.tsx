import { formatDecimal } from '@booster/core';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type Pdf } from '../api.js';
import { Icon } from '../icons.js';
import { go } from '../route.js';
import { loadSession, useStore } from '../store.js';

GlobalWorkerOptions.workerSrc = workerUrl;

/** O arquivo sai completo; na tela, as primeiras páginas bastam para conferir. */
const SHOWN = 10;

interface Ready {
  pdf: Pdf;
  url: string;
  /** `null` quando o navegador não consegue mostrar. O arquivo continua bom para baixar. */
  document: PDFDocumentProxy | null;
}

export default function PdfPage() {
  const report = useStore((state) => state.report)!;
  const session = useStore((state) => state.session);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let dispose = () => {};
    setReady(null);
    setError(null);
    (async () => {
      const { pdf, file } = await api.pdf(report, abort.signal);
      const loading = getDocument({ data: await file.arrayBuffer() });
      const url = URL.createObjectURL(file);
      dispose = () => {
        URL.revokeObjectURL(url);
        void loading.destroy();
      };
      const document = await loading.promise.catch(() => null);
      if (abort.signal.aborted) dispose();
      else setReady({ pdf, url, document });
    })()
      .catch((reason: Error) => {
        if (!abort.signal.aborted) setError(reason);
      })
      .finally(() => void loadSession());
    return () => {
      abort.abort();
      dispose();
    };
  }, [report, attempt]);

  const pages = ready?.document?.numPages ?? ready?.pdf.pages ?? 0;
  const limit = session?.limit;
  const limitReached = error instanceof ApiError && error.limit;
  return (
    <>
      <header className="top pdf-top">
        <button className="btn" onClick={() => go('editor')}>
          <Icon name="back" />
          Voltar a editar
        </button>
        <b className="name">{report.doc.name || 'Relatório sem nome'}</b>
        {ready && pages > 0 && (
          <span className="state">
            {pages === 1 ? '1 página' : `${formatDecimal(pages, 0, 0)} páginas`}
            {ready.pdf.renderMs !== null && `, gerado em ${formatDecimal(ready.pdf.renderMs / 1000, 1, 2)} s`}
          </span>
        )}
        <div className="sp" />
        {limit && (
          <span className="state">
            {limit.used} de {limit.max} PDFs {limit.period === 'hour' ? 'nesta hora' : 'neste mês'}
          </span>
        )}
        {ready ? (
          <a className="btn pri" href={ready.url} download={`${report.doc.name || 'relatorio'}.pdf`}>
            <Icon name="download" />
            Baixar PDF
          </a>
        ) : (
          <button className="btn pri" disabled>
            <Icon name="download" />
            Baixar PDF
          </button>
        )}
      </header>
      <main className="desk pdf" aria-busy={!ready && !error}>
        {error ? (
          <div className="message">
            <h1>{limitReached ? 'O limite de PDFs acabou por agora' : 'O PDF não saiu'}</h1>
            <p>{error.message}</p>
            <div className="row">
              {limitReached && !session?.user ? (
                <button className="btn pri" onClick={() => useStore.setState({ login: { then: () => setAttempt((n) => n + 1) } })}>
                  Entrar
                </button>
              ) : (
                <button className="btn pri" onClick={() => setAttempt((n) => n + 1)}>
                  Tentar de novo
                </button>
              )}
              <button className="btn" onClick={() => go('editor')}>
                Voltar a editar
              </button>
            </div>
          </div>
        ) : ready && !ready.document ? (
          <div className="message">
            <h1>O PDF está pronto</h1>
            <p>Este navegador não conseguiu mostrar as páginas aqui. Use Baixar PDF para abrir o arquivo.</p>
          </div>
        ) : ready?.document ? (
          <>
            {Array.from({ length: Math.min(pages, SHOWN) }, (_, i) => (
              <PageCanvas key={i} document={ready.document!} number={i + 1} />
            ))}
            {pages > SHOWN && (
              <p className="note">
                Mostrando as {SHOWN} primeiras de {formatDecimal(pages, 0, 0)} páginas. O arquivo sai completo.
              </p>
            )}
          </>
        ) : (
          <div className="message" role="status">
            <div className="printing" aria-hidden="true">
              <i />
            </div>
            <h1>Gerando o PDF</h1>
            <p>{formatDecimal(report.data.rows.length, 0, 0)} linhas. Costuma levar poucos segundos.</p>
          </div>
        )}
      </main>
    </>
  );
}

function PageCanvas({ document, number }: { document: PDFDocumentProxy; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancel = () => {};
    let stopped = false;
    (async () => {
      const page = await document.getPage(number);
      if (stopped || !canvas.current) return;
      // O PDF mede em pontos (72 por polegada) e a tela em pixels (96).
      const scale = (96 / 72) * Math.min(Math.max(devicePixelRatio, 1.5), 2);
      const task = page.render({ canvas: canvas.current, viewport: sized(canvas.current, page.getViewport({ scale })) });
      cancel = () => task.cancel();
      await task.promise;
    })().catch((error: Error) => {
      if (!stopped) console.error(error);
    });
    return () => {
      stopped = true;
      cancel();
    };
  }, [document, number]);
  return <canvas ref={canvas} className="sheet" role="img" aria-label={`Página ${number}`} />;
}

function sized<T extends { width: number; height: number }>(canvas: HTMLCanvasElement, viewport: T): T {
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
  canvas.classList.toggle('wide', viewport.width > viewport.height);
  return viewport;
}
