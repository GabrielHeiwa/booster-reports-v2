import { formatDecimal } from '@booster/core';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon } from '../icons.js';
import { toastError } from '../store.js';
import { TopBar } from '../top-bar.js';

type QueueEvent = { at: number } & (
  | { type: 'batch-started'; total: number }
  | { type: 'batch-finished'; total: number; failed: number; ms: number }
  | { type: 'screen'; ms: number; ahead: number }
  | { type: 'pdf'; slot: number; pages: number | null; ms: number; engine: 'fagus' | 'chromium' }
  | { type: 'fallback' | 'failed' | 'worker-up' | 'worker-down'; slot: number }
  | { type: 'returned'; index: number | null }
);

interface Snapshot {
  now: number;
  waiting: number;
  active: number;
  workers: { slot: number; task: 'pdf' | 'batch' | 'screen' | null; done: number }[];
  batch: {
    id: string;
    total: number;
    startedAt: number;
    finishedAt: number | null;
    /** Um número por PDF, na ordem de CELLS. */
    cells: string;
    crashUsed: boolean;
  } | null;
  events: QueueEvent[];
}

const CELLS = [
  { color: 'var(--q-wait)', name: 'Na fila' },
  { color: 'var(--q-run)', name: 'Gerando' },
  { color: 'var(--q-done)', name: 'Prontos' },
  { color: 'var(--q-back)', name: 'Voltaram para a fila' },
  { color: 'var(--q-fail)', name: 'Falharam' },
];
const DEMO_SIZE = 100;
const seconds = (ms: number) => (ms < 100 ? 'menos de 0,1 s' : `${formatDecimal(ms / 1000, 1, 1)} s`);
const inPages = (pages: number | null) => (pages === null ? '' : pages === 1 ? ' de 1 página' : ` de ${formatDecimal(pages, 0, 0)} páginas`);
const time = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium' });

function describe(event: QueueEvent): string {
  switch (event.type) {
    case 'batch-started':
      return `Lote de ${event.total} PDFs entrou na fila`;
    case 'batch-finished':
      return event.failed
        ? `Lote terminou em ${seconds(event.ms)}, e ${event.failed} falharam`
        : `Lote pronto em ${seconds(event.ms)}, sem perder nenhum PDF`;
    case 'screen':
      return `PDF pedido na tela saiu em ${seconds(event.ms)}, na frente de ${event.ahead} do lote`;
    case 'pdf':
      return `Gerador ${event.slot} fez um PDF${inPages(event.pages)} em ${seconds(event.ms)}${event.engine === 'chromium' ? ', no motor reserva' : ''}`;
    case 'fallback':
      return `O motor principal falhou no gerador ${event.slot} e o reserva assumiu`;
    case 'failed':
      return `Um PDF falhou depois de três tentativas`;
    case 'returned':
      return event.index === null
        ? 'Um pedido de um gerador que caiu voltou para a fila'
        : `O PDF ${event.index + 1} voltou para a fila`;
    case 'worker-up':
      return `Gerador ${event.slot} entrou no ar`;
    case 'worker-down':
      return `Gerador ${event.slot} caiu`;
  }
}

const TASKS = { pdf: 'Gerando o PDF de alguém', batch: 'Gerando o lote', screen: 'Gerando o PDF pedido na tela' };

export function QueuePage() {
  const [queue, setQueue] = useState<Snapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Se a conexão cair, o navegador tenta de novo sozinho.
    const source = new EventSource('/api/queue/events');
    source.onmessage = ({ data }: MessageEvent<string>) => {
      setQueue(JSON.parse(data) as Snapshot);
      setOffline(false);
    };
    source.onerror = () => setOffline(true);
    return () => source.close();
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  };

  const batch = queue?.batch ?? null;
  const running = Boolean(batch && !batch.finishedAt);
  const cells = batch?.cells ?? '0'.repeat(DEMO_SIZE);
  const count = (state: number) => (batch ? cells.split(String(state)).length - 1 : 0);
  const elapsed = batch && queue ? (batch.finishedAt ?? queue.now) - batch.startedAt : 0;
  const pace = count(2) > 4 && elapsed > 1_000 ? (count(2) / elapsed) * 60_000 : 0;

  return (
    <>
      <TopBar />
      <main className="page queue">
        <div className="in">
          <h1>Fila de geração</h1>
          <p>
            Esta é a fila de verdade. O lote de teste gera {DEMO_SIZE} PDFs de 1.000 linhas cada e descarta o
            resultado.
          </p>
          <div className="qg">
            <div>
              <div className="row">
                <button className="btn pri" disabled={running || busy || !queue} onClick={() => void run(api.startDemo)}>
                  Gerar {DEMO_SIZE} PDFs
                </button>
                {offline && <span className="state">Sem conexão com a fila. Tentando de novo…</span>}
              </div>
              <Grid cells={cells} />
              <ul className="leg">
                {CELLS.map(({ color, name }, state) =>
                  state === 4 && !count(4) ? null : (
                    <li key={name}>
                      <i style={{ background: color }} />
                      {name}: <b>{count(state)}</b>
                    </li>
                  ),
                )}
                {pace > 0 && (
                  <li>
                    Ritmo: <b>{formatDecimal(pace, 0, 0)} PDFs por minuto</b>
                  </li>
                )}
              </ul>
            </div>
            <div>
              <h2>Geradores</h2>
              <ul className="wk">
                {queue?.workers.map(({ slot, task, done }) => (
                  <li key={slot}>
                    <Icon name="worker" />
                    <span>
                      <b>Gerador {slot}</b>
                      <small>
                        {task ? TASKS[task] : 'Esperando trabalho'}, {done === 1 ? '1 pronto' : `${formatDecimal(done, 0, 0)} prontos`}
                      </small>
                    </span>
                  </li>
                ))}
                {queue && !queue.workers.length && <li>Nenhum gerador no ar agora.</li>}
              </ul>
              <h2>Teste a fila</h2>
              <div className="stack">
                <button className="btn" disabled={!running || busy} onClick={() => void run(api.askScreenPdf)}>
                  Pedir 1 PDF pela tela
                </button>
                <button
                  className="btn"
                  disabled={!running || busy || batch?.crashUsed}
                  onClick={() => void run(api.crashWorker)}
                >
                  Derrubar um gerador
                </button>
              </div>
              <p className="hint">
                Quem espera na tela passa na frente do lote. Se um gerador cair, o PDF dele volta para a fila.
              </p>
            </div>
          </div>
          <h2>O que aconteceu</h2>
          <ul className="ev" aria-live="polite">
            {queue?.events.map((event) => (
              <li key={`${event.at}-${event.type}`}>
                <time>{time.format(event.at)}</time>
                {describe(event)}
              </li>
            ))}
            {queue && !queue.events.length && <li>Nada ainda. Gere um lote para ver a fila trabalhar.</li>}
          </ul>
        </div>
      </main>
    </>
  );
}

function Grid({ cells }: { cells: string }) {
  return (
    <div className="cells" role="img" aria-label="Cada quadrado é um PDF do lote">
      {[...cells].map((cell, i) => (
        <i key={i} style={{ background: CELLS[Number(cell)]!.color }} />
      ))}
    </div>
  );
}
