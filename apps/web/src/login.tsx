import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { loadSession, useStore } from './store.js';

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(element: HTMLElement, options: Record<string, unknown>): void;
}
declare global {
  var google: { accounts: { id: GoogleId } } | undefined;
}

let script: Promise<void> | undefined;
/** O código do Google só carrega quando alguém pede para entrar. */
const loadGoogle = (): Promise<void> =>
  (script ??= new Promise((resolve, reject) => {
    const element = document.createElement('script');
    element.src = 'https://accounts.google.com/gsi/client';
    element.onload = () => resolve();
    element.onerror = () => {
      script = undefined;
      reject(new Error('Não conseguimos abrir o login do Google. Confira a internet e tente de novo.'));
    };
    document.head.append(element);
  }));

const close = () => useStore.setState({ login: null });

export function LoginDialog() {
  const login = useStore((state) => state.login);
  const clientId = useStore((state) => state.session?.googleClientId);
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!login) return dialog.current?.close();
    setError('');
    dialog.current?.showModal();
    if (!clientId) return;
    const enter = async ({ credential }: { credential: string }) => {
      try {
        await api.login(credential);
        await loadSession();
        close();
        login.then?.();
      } catch (reason) {
        setError((reason as Error).message);
      }
    };
    loadGoogle()
      .then(() => {
        if (!google || !button.current) return;
        google.accounts.id.initialize({ client_id: clientId, callback: (response) => void enter(response) });
        google.accounts.id.renderButton(button.current, { size: 'large', text: 'continue_with', locale: 'pt-BR' });
      })
      .catch((reason: Error) => setError(reason.message));
  }, [login, clientId]);

  return (
    <dialog ref={dialog} className="dialog" onClose={close} aria-labelledby="login-title">
      <h2 id="login-title">{clientId ? 'Entre para salvar' : 'O login ainda não está ligado'}</h2>
      {clientId ? (
        <>
          <p>Com a sua conta, o relatório fica guardado e abre em qualquer computador. São 200 PDFs por mês.</p>
          <div ref={button} className="google" />
        </>
      ) : (
        <p>
          Este servidor ainda não tem o login do Google configurado. O seu rascunho continua guardado neste
          navegador.
        </p>
      )}
      {error && <p className="warn">{error}</p>}
      <button className="btn" onClick={close}>
        {clientId ? 'Agora não' : 'Entendi'}
      </button>
    </dialog>
  );
}
