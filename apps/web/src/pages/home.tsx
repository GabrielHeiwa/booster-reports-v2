import { blankReport, Fields, type ReportInput, Renderer, splitCopies, TEMPLATES } from '@booster/core';
import { type CSSProperties, useMemo } from 'react';
import { Icon } from '../icons.js';
import { go } from '../route.js';
import { open, useStore } from '../store.js';
import { TopBar } from '../top-bar.js';

/** A folha de verdade, em miniatura: usa o mesmo desenho do editor e do PDF. */
function Thumbnail({ report: { doc, data } }: { report: ReportInput }) {
  const html = useMemo(() => {
    const renderer = new Renderer(new Fields(doc, splitCopies(doc, data)[0]!));
    return doc.blocks.map((block) => `<div class="blk">${renderer.block(block)}</div>`).join('');
  }, [doc, data]);
  return (
    <span className="th" aria-hidden="true">
      <span
        className="paper"
        style={{ '--c': doc.color } as CSSProperties}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </span>
  );
}

export function Home() {
  const draft = useStore((state) => state.report);
  const templates = useMemo(() => TEMPLATES.map((template) => ({ ...template, report: template.create() })), []);
  const [lead, ...others] = templates;
  return (
    <>
      <TopBar />
      <main className="page">
        <div className="in">
          <h1>Qual relatório você quer montar?</h1>
          <p>Escolha um modelo pronto, traga a sua planilha e ajuste o que precisar.</p>
          {draft && (
            <div className="resume">
              <span>
                Você parou em <b>{draft.doc.name || 'Relatório sem nome'}</b>.
              </span>
              <button className="btn" onClick={() => go('editor')}>
                Continuar
              </button>
            </div>
          )}
          <div className="pick">
            <button className="lead" onClick={() => open(lead!.create())}>
              <Thumbnail report={lead!.report} />
              <span className="ft">
                <span>
                  <b>{lead!.name}</b>
                  <small>{lead!.description}</small>
                </span>
                <span className="btn pri">Usar este modelo</span>
              </span>
            </button>
            <div className="others">
              {others.map((template) => (
                <button key={template.id} onClick={() => open(template.create())}>
                  <Thumbnail report={template.report} />
                  <span>
                    <b>{template.name}</b>
                    <small>{template.description}</small>
                  </span>
                </button>
              ))}
              <button className="btn" onClick={() => open(blankReport())}>
                <Icon name="plus" />
                Começar em branco
              </button>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
