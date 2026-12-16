import { useCallback, useEffect, useState } from 'react';
import { api, type SavedReport } from '../api.js';
import { go } from '../route.js';
import { open, toastError, useStore } from '../store.js';
import { TopBar } from '../top-bar.js';

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function SavedReports() {
  const session = useStore((state) => state.session);
  const userEmail = session?.user?.email;
  const [reports, setReports] = useState<SavedReport[] | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState('');

  const load = useCallback(() => {
    setError('');
    api.reports().then(setReports, (reason: Error) => setError(reason.message));
  }, []);
  useEffect(() => {
    setReports(null);
    if (userEmail) load();
  }, [userEmail, load]);

  const openSaved = async (id: string) => {
    try {
      open(await api.report(id), id);
    } catch (reason) {
      toastError(reason);
    }
  };
  const remove = async (id: string) => {
    try {
      await api.deleteReport(id);
      setReports((list) => list?.filter((report) => report.id !== id) ?? null);
    } catch (reason) {
      toastError(reason);
    }
  };

  return (
    <>
      <TopBar />
      <main className="page">
        <div className="in narrow">
          <h1>Relatórios salvos</h1>
          {!userEmail ? (
            <>
              <p>Entre com a sua conta para guardar relatórios e abrir de qualquer computador.</p>
              <button className="btn pri" onClick={() => useStore.setState({ login: {} })}>
                Entrar
              </button>
            </>
          ) : error ? (
            <>
              <p className="warn">{error}</p>
              <button className="btn" onClick={load}>
                Tentar de novo
              </button>
            </>
          ) : !reports ? (
            <p>Carregando…</p>
          ) : !reports.length ? (
            <>
              <p>Nada salvo ainda. Abra um modelo, ajuste e use o botão Salvar.</p>
              <button className="btn pri" onClick={() => go('modelos')}>
                Ver os modelos
              </button>
            </>
          ) : (
            <ul className="saved">
              {reports.map(({ id, name, updatedAt }) => (
                <li key={id}>
                  <span>
                    <b>{name}</b>
                    <small>Salvo em {date.format(new Date(updatedAt))}</small>
                  </span>
                  {confirming === id ? (
                    <>
                      <button className="btn danger" autoFocus onClick={() => void remove(id)}>
                        Excluir de vez
                      </button>
                      <button className="btn" onClick={() => setConfirming('')}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="btn" onClick={() => void openSaved(id)} aria-label={`Abrir ${name}`}>
                        Abrir
                      </button>
                      <button className="btn quiet" onClick={() => setConfirming(id)} aria-label={`Excluir ${name}`}>
                        Excluir
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
