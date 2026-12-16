import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Editor } from './editor/editor.js';
import { LoginDialog } from './login.js';
import { Home } from './pages/home.js';
import { QueuePage } from './pages/queue.js';
import { SavedReports } from './pages/saved-reports.js';
import { useRoute } from './route.js';
import { forgetDraft, loadSession, useStore } from './store.js';

// O leitor de PDF é pesado e só esta tela usa.
const PdfPage = lazy(() => import('./pages/pdf.js'));

export function App() {
  const route = useRoute();
  const hasReport = useStore((state) => state.report !== null);
  useEffect(() => void loadSession(), []);

  const needsReport = route === 'editor' || route === 'pdf';
  return (
    <Recovery>
      {route === 'fila' ? (
        <QueuePage />
      ) : route === 'meus' ? (
        <SavedReports />
      ) : needsReport && hasReport ? (
        route === 'pdf' ? (
          <Suspense>
            <PdfPage />
          </Suspense>
        ) : (
          <Editor />
        )
      ) : (
        <Home />
      )}
      <LoginDialog />
      <Toast />
    </Recovery>
  );
}

function Toast() {
  const toast = useStore((state) => state.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 2_200 + toast.text.length * 45);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <div className={visible ? 'toast on' : 'toast'} role="status">
      {toast?.text}
    </div>
  );
}

/** Um rascunho estragado não pode prender a pessoa numa tela em branco. */
class Recovery extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError = () => ({ failed: true });

  private readonly restart = () => {
    forgetDraft();
    // Sem salvar o rascunho de novo na saída.
    useStore.setState({ report: null });
    location.hash = '';
    location.reload();
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <div className="in">
          <h1>Esta tela parou de funcionar</h1>
          <p>Recarregue a página. Se acontecer de novo, comece com um rascunho limpo.</p>
          <div className="row">
            <button className="btn pri" onClick={() => location.reload()}>
              Recarregar
            </button>
            <button className="btn" onClick={this.restart}>
              Apagar o rascunho e recomeçar
            </button>
          </div>
        </div>
      </main>
    );
  }
}
