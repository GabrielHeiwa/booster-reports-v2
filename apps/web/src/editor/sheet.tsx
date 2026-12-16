import { BLOCK_NAMES, type BlockType, Fields, Renderer, splitCopies } from '@booster/core';
import { type CSSProperties, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons.js';
import { addBlock, duplicateBlock, moveBlock, removeBlock, select, shiftBlock, useStore } from '../store.js';
import { drag, startDrag } from './drag.js';

/** A folha A4 na tela, em pixels. */
const A4 = { short: 794, long: 1123 };

interface Drop {
  id: string;
  after: boolean;
}

/** A folha cabe na largura que sobrar, sem passar do tamanho real. */
function useFit(width: number) {
  const desk = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = desk.current;
    if (!element) return;
    const fit = () => {
      if (!element.clientWidth) return;
      const margin = innerWidth <= 760 ? 20 : 48;
      element.style.setProperty('--z', Math.min(1, (element.clientWidth - margin) / width).toFixed(3));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return desk;
}

export function Sheet() {
  const report = useStore((state) => state.preview)!;
  const selected = useStore((state) => state.selected);
  const marks = useStore((state) => state.marks);
  const { doc, data } = report;
  const width = doc.landscape ? A4.long : A4.short;
  const desk = useFit(width);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [menu, setMenu] = useState<{ at: number; anchor: Element } | null>(null);

  const copies = useMemo(() => splitCopies(doc, data), [doc.repeatBy, data]);
  const renderer = useMemo(() => new Renderer(new Fields(doc, copies[0]!), { editing: true }), [doc, copies]);
  const openMenu = useCallback((at: number, anchor: Element) => setMenu({ at, anchor }), []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const endDrag = () => {
    drag.current = null;
    setDrop(null);
  };

  return (
    <main
      ref={desk}
      className={marks ? 'desk' : 'desk nomark'}
      aria-label="Folha"
      onClick={(event) => {
        if (event.target === event.currentTarget) select(null);
      }}
      onDragOver={(event) => {
        if (!drag.current) return;
        event.preventDefault();
        const block = (event.target as Element).closest<HTMLElement>('[data-block]');
        if (!block) return setDrop(null);
        const { top, height } = block.getBoundingClientRect();
        const next = { id: block.dataset['block']!, after: event.clientY > top + height / 2 };
        setDrop((before) => (before?.id === next.id && before.after === next.after ? before : next));
      }}
      onDrop={(event) => {
        const dragged = drag.current;
        if (!dragged) return;
        event.preventDefault();
        const target = doc.blocks.findIndex((block) => block.id === drop?.id);
        const at = target < 0 ? doc.blocks.length : target + (drop!.after ? 1 : 0);
        endDrag();
        if ('move' in dragged) moveBlock(dragged.move, at);
        else addBlock(dragged.create, at);
      }}
      onDragEnd={endDrag}
    >
      {copies.length > 1 && (
        <p className="copies">
          Via 1 de {copies.length}, separadas por {doc.repeatBy}. Todas saem no mesmo PDF.
        </p>
      )}
      <div
        className="paper"
        style={{ '--c': doc.color, width, minHeight: doc.landscape ? A4.short : A4.long } as CSSProperties}
      >
        {doc.blocks.map((block, i) => (
          <SheetBlock
            key={block.id}
            id={block.id}
            type={block.type}
            html={renderer.block(block)}
            index={i}
            count={doc.blocks.length}
            selected={selected === block.id}
            drop={drop?.id === block.id ? (drop.after ? 'after' : 'before') : undefined}
            onAdd={openMenu}
          />
        ))}
        {!doc.blocks.length && (
          <div className="empty first">
            <p>A folha está vazia.</p>
            <button className="btn" onClick={(event) => openMenu(0, event.currentTarget)}>
              <Icon name="plus" />
              Adicionar o primeiro bloco
            </button>
          </div>
        )}
        <div className="pf" onClick={() => select(null)}>
          <span dangerouslySetInnerHTML={{ __html: renderer.template(doc.footer) || 'Rodapé' }} />
          <span>{doc.pageNumbers && 'Página 1'}</span>
        </div>
      </div>
      {menu && <AddMenu at={menu.at} anchor={menu.anchor} onClose={closeMenu} />}
    </main>
  );
}

interface SheetBlockProps {
  id: string;
  type: BlockType;
  html: string;
  index: number;
  count: number;
  selected: boolean;
  drop: 'before' | 'after' | undefined;
  onAdd: (at: number, anchor: Element) => void;
}

const SheetBlock = memo(({ id, type, html, index, count, selected, drop, onAdd }: SheetBlockProps) => {
  const element = useRef<HTMLDivElement>(null);

  // Um bloco novo pode nascer fora da parte visível da folha.
  useEffect(() => {
    const block = element.current;
    const desk = block?.closest('.desk');
    if (!selected || !block || !desk) return;
    const { top, bottom } = block.getBoundingClientRect();
    const view = desk.getBoundingClientRect();
    if (bottom < view.top + 20 || top > view.bottom - 40) block.scrollIntoView({ block: 'center' });
  }, [selected, index]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      useStore.setState({ selected: id, mobile: 'settings' });
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('.pane.r :is(input, textarea, select, button)')?.focus(),
      );
    }
    if (event.key === 'Delete') {
      const next = event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling;
      removeBlock(id);
      if (next instanceof HTMLElement) next.focus();
    }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      shiftBlock(id, event.key === 'ArrowUp' ? -1 : 1);
    }
  };

  return (
    <div
      ref={element}
      className={`blk${selected ? ' sel' : ''}${drop ? ` drop-${drop}` : ''}`}
      data-block={id}
      tabIndex={0}
      role="group"
      aria-label={`${BLOCK_NAMES[type]}, bloco ${index + 1} de ${count}`}
      onClick={() => select(id)}
      onKeyDown={onKeyDown}
    >
      {selected && (
        <div className="tools" onClick={(event) => event.stopPropagation()}>
          <span
            className="grab"
            draggable
            title="Arraste para mover"
            onDragStart={(event) => {
              startDrag(event, { move: id });
              event.dataTransfer.setDragImage(element.current!, 20, 10);
            }}
          >
            <Icon name="grab" />
          </span>
          <button disabled={index === 0} aria-label="Subir bloco" title="Subir" onClick={() => shiftBlock(id, -1)}>
            <Icon name="up" />
          </button>
          <button
            disabled={index === count - 1}
            aria-label="Descer bloco"
            title="Descer"
            onClick={() => shiftBlock(id, 1)}
          >
            <Icon name="down" />
          </button>
          <button aria-label="Duplicar bloco" title="Duplicar" onClick={() => duplicateBlock(id)}>
            <Icon name="copy" />
          </button>
          <button aria-label="Excluir bloco" title="Excluir" onClick={() => removeBlock(id)}>
            <Icon name="remove" />
          </button>
        </div>
      )}
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <button
        className="add"
        aria-label="Adicionar bloco aqui"
        title="Adicionar bloco aqui"
        onClick={(event) => {
          event.stopPropagation();
          onAdd(index + 1, event.currentTarget);
        }}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
});

function AddMenu({ at, anchor, onClose }: { at: number; anchor: Element; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = menu.current!;
    element.showPopover();
    const { left, width, top, bottom } = anchor.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = element;
    const below = bottom + 6 + offsetHeight <= innerHeight;
    element.style.left = `${Math.max(8, Math.min(left + width / 2 - offsetWidth / 2, innerWidth - offsetWidth - 8))}px`;
    element.style.top = `${below ? bottom + 6 : Math.max(8, top - offsetHeight - 6)}px`;
    element.querySelector('button')?.focus();
  }, [anchor]);
  return (
    <div
      ref={menu}
      popover="auto"
      className="menu"
      role="group"
      aria-label="Adicionar bloco"
      onToggle={(event) => {
        if (event.newState === 'closed') onClose();
      }}
    >
      <BlockButtons
        onPick={(type) => {
          addBlock(type, at);
          onClose();
        }}
      />
    </div>
  );
}

const BLOCKS = Object.entries(BLOCK_NAMES) as [BlockType, string][];

export const BlockButtons = ({ onPick, draggable }: { onPick: (type: BlockType) => void; draggable?: boolean }) =>
  BLOCKS.map(([type, name]) => (
    <button
      key={type}
      draggable={draggable}
      onClick={() => onPick(type)}
      onDragStart={(event) => startDrag(event, { create: type })}
      onDragEnd={() => (drag.current = null)}
    >
      <Icon name={type} />
      {name}
    </button>
  ));
