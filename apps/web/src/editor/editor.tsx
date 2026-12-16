import { useEffect, useState } from 'react';
import { Icon } from '../icons.js';
import { go } from '../route.js';
import { isSaved, readSheet, redo, save, select, setDoc, undo, useStore } from '../store.js';
import { DataPanel } from './data-panel.js';
import { isFile } from './drag.js';
import { SettingsPanel } from './settings-panel.js';
import { Sheet } from './sheet.js';

const TYPING = 'input:not([type=checkbox], [type=color]), textarea, select';

function onKeyDown(event: KeyboardEvent) {
  const typing = event.target instanceof Element && event.target.matches(TYPING);
  if (event.key === 'Escape' && !document.querySelector(':popover-open, dialog[open]')) select(null);
  if (!event.ctrlKey && !event.metaKey) return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    void save();
  }
  // Dentro de um campo de texto vale o desfazer do próprio navegador.
  if (typing) return;
  if (key === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  }
  if (key === 'y') {
    event.preventDefault();
    redo();
  }
}

const PARTS = [
  ['data', 'Dados'],
  ['sheet', 'Folha'],
  ['settings', 'Ajustes'],
] as const;

export function Editor() {
  const mobile = useStore((state) => state.mobile);
  const [fileOver, setFileOver] = useState(false);

  useEffect(() => {
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className="editor"
      onDragOver={(event) => {
        if (!isFile(event)) return;
        event.preventDefault();
        setFileOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFileOver(false);
      }}
      onDrop={(event) => {
        setFileOver(false);
        if (!isFile(event)) return;
        event.preventDefault();
        void readSheet(event.dataTransfer.files[0]);
      }}
    >
      <EditorBar />
      <div className="mob">
        <div className="seg" role="group" aria-label="Parte da tela">
          {PARTS.map(([part, name]) => (
            <button key={part} aria-pressed={mobile === part} onClick={() => useStore.setState({ mobile: part })}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="ed" data-part={mobile}>
        <aside className={fileOver ? 'pane l over' : 'pane l'} aria-label="Dados e blocos">
          <DataPanel />
        </aside>
        <Sheet />
        <aside className="pane r" aria-label="Ajustes">
          <SettingsPanel />
        </aside>
      </div>
    </div>
  );
}

function EditorBar() {
  const name = useStore((state) => state.report!.doc.name);
  const empty = useStore((state) => state.report!.doc.blocks.length === 0);
  const canUndo = useStore((state) => state.past.length > 0);
  const canRedo = useStore((state) => state.future.length > 0);
  const saving = useStore((state) => state.saving);
  const saved = useStore(isSaved);
  const inAccount = useStore((state) => Boolean(state.savedIds[state.report!.key]));
  return (
    <header className="top">
      <button
        className="btn icon quiet"
        onClick={() => go('modelos')}
        aria-label="Voltar aos modelos"
        title="Voltar aos modelos"
      >
        <Icon name="back" />
      </button>
      <input
        className="title"
        value={name}
        maxLength={120}
        placeholder="Relatório sem nome"
        aria-label="Nome do relatório"
        onChange={(event) => setDoc({ name: event.target.value }, 'name')}
      />
      <span className="state">
        {saved ? <b>Salvo</b> : inAccount ? 'Mudanças não salvas' : 'Rascunho neste navegador'}
      </span>
      <div className="sp" />
      <button className="btn icon quiet" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <Icon name="undo" />
      </button>
      <button className="btn icon quiet" aria-label="Refazer" title="Refazer (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
        <Icon name="redo" />
      </button>
      <button className="btn" disabled={saving || saved} onClick={() => void save()}>
        {saving ? 'Salvando…' : 'Salvar'}
      </button>
      <button
        className="btn pri"
        disabled={empty}
        title={empty ? 'Adicione um bloco para gerar o PDF' : undefined}
        onClick={() => go('pdf')}
      >
        <Icon name="pdf" />
        Ver PDF
      </button>
    </header>
  );
}
