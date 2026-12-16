import { type Block, BLOCK_NAMES, type BlockProps, type BlockType, Fields, splitCopies } from '@booster/core';
import { type ReactNode, useMemo, useRef } from 'react';
import { Icon } from '../icons.js';
import { duplicateBlock, removeBlock, setDoc, setProps, shiftBlock, toast, useStore } from '../store.js';

export function SettingsPanel() {
  const block = useStore((state) => state.report!.doc.blocks.find(({ id }) => id === state.selected));
  return block ? <BlockSettings key={block.id} block={block} /> : <ReportSettings />;
}

const COLORS = [
  ['#1f5c4d', 'Verde'],
  ['#1f3f8c', 'Azul'],
  ['#8a2f3c', 'Vinho'],
  ['#8a4b08', 'Ocre'],
  ['#2c343b', 'Grafite'],
] as const;

function ReportSettings() {
  const { doc, data } = useStore((state) => state.report!);
  const copies = useMemo(() => splitCopies(doc, data).length, [doc.repeatBy, data]);
  return (
    <>
      <div className="sec">
        <h2>Relatório</h2>
        <p>Clique em um bloco da folha para ajustar só ele.</p>
        <div className="lbl">Cor</div>
        <div className="sw">
          {COLORS.map(([color, name]) => (
            <button
              key={color}
              style={{ background: color }}
              aria-label={name}
              title={name}
              aria-pressed={doc.color === color}
              onClick={() => setDoc({ color })}
            />
          ))}
          <label title="Outra cor">
            <input
              type="color"
              aria-label="Outra cor"
              value={doc.color}
              onChange={(event) => setDoc({ color: event.target.value }, 'color')}
            />
          </label>
        </div>
        <Choice
          label="Folha"
          value={doc.landscape ? 'landscape' : 'portrait'}
          options={[
            ['portrait', 'A4 em pé'],
            ['landscape', 'A4 deitada'],
          ]}
          onChange={(value) => setDoc({ landscape: value === 'landscape' })}
        />
        <label className="f">
          Rodapé
          <input
            className="inp"
            maxLength={500}
            value={doc.footer}
            onChange={(event) => setDoc({ footer: event.target.value }, 'footer')}
          />
        </label>
        <Check label="Numerar as páginas" checked={doc.pageNumbers} onChange={(pageNumbers) => setDoc({ pageNumbers })} />
      </div>
      <div className="sec">
        <h2>Uma via para cada</h2>
        <p>Repete o relatório inteiro, cada via só com as linhas dela.</p>
        <select
          aria-label="Uma via para cada"
          value={doc.repeatBy}
          onChange={(event) => setDoc({ repeatBy: event.target.value })}
        >
          <option value="">Uma via só, com tudo</option>
          {data.columns.map(({ name }) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {doc.repeatBy && (
          <p className="hint">{copies === 1 ? 'Vai sair 1 via.' : `Vão sair ${copies} vias, no mesmo PDF.`}</p>
        )}
      </div>
    </>
  );
}

function BlockSettings({ block }: { block: Block }) {
  const { blocks } = useStore((state) => state.report!.doc);
  const index = blocks.indexOf(block);
  return (
    <>
      <div className="sec">
        <h2>{BLOCK_NAMES[block.type]}</h2>
        <BlockForm block={block} />
      </div>
      <div className="sec row">
        <button
          className="btn icon"
          aria-label="Subir bloco"
          title="Subir"
          disabled={index === 0}
          onClick={() => shiftBlock(block.id, -1)}
        >
          <Icon name="up" />
        </button>
        <button
          className="btn icon"
          aria-label="Descer bloco"
          title="Descer"
          disabled={index === blocks.length - 1}
          onClick={() => shiftBlock(block.id, 1)}
        >
          <Icon name="down" />
        </button>
        <button className="btn" onClick={() => duplicateBlock(block.id)}>
          <Icon name="copy" />
          Duplicar
        </button>
        <button className="btn" onClick={() => removeBlock(block.id)}>
          <Icon name="remove" />
          Excluir
        </button>
      </div>
    </>
  );
}

function BlockForm({ block }: { block: Block }) {
  const { doc, data } = useStore((state) => state.report!);
  const fields = useMemo(() => new Fields(doc, splitCopies(doc, data)[0]!), [doc, data]);
  const columns = data.columns.map(({ name }) => name);
  const change = <T extends BlockType>(props: Partial<BlockProps[T]>, typing?: string) =>
    setProps<T>(block.id, props, typing);

  switch (block.type) {
    case 'header': {
      const { title, subtitle, side, logo } = block.props;
      return (
        <WithFields names={fields.single()}>
          <Line label="Título" value={title} onChange={(value) => change<'header'>({ title: value }, 'title')} />
          <Line
            label="Linha de baixo"
            value={subtitle}
            onChange={(value) => change<'header'>({ subtitle: value }, 'subtitle')}
          />
          <Lines label="Lado direito" max={500} value={side} onChange={(value) => change<'header'>({ side: value }, 'side')} />
          <div className="lbl">Logo</div>
          <ImagePicker src={logo} onChange={(value) => change<'header'>({ logo: value })} removable />
        </WithFields>
      );
    }
    case 'text':
      return (
        <WithFields names={fields.single()}>
          <Lines label="Texto" value={block.props.text} onChange={(text) => change<'text'>({ text }, 'text')} />
          <Choice
            label="Tamanho"
            value={block.props.size}
            options={[
              ['normal', 'Normal'],
              ['title', 'Título'],
              ['small', 'Pequeno'],
            ]}
            onChange={(size) => change<'text'>({ size })}
          />
        </WithFields>
      );
    case 'fields':
      return (
        <>
          <Choice
            label="Campos por linha"
            value={String(block.props.perRow) as '2' | '3' | '4'}
            options={[
              ['2', '2'],
              ['3', '3'],
              ['4', '4'],
            ]}
            onChange={(value) => change<'fields'>({ perRow: Number(value) as 2 | 3 | 4 })}
          />
          <CheckList
            label="Campos"
            chosen={block.props.fields}
            all={fields.single()}
            onChange={(chosen) => change<'fields'>({ fields: chosen })}
          />
        </>
      );
    case 'table':
      return (
        <>
          <CheckList
            label="Colunas, na ordem"
            chosen={block.props.columns}
            all={columns}
            onChange={(chosen) => change<'table'>({ columns: chosen })}
          />
          <Choice
            label="Agrupar por"
            value={block.props.groupBy}
            options={[['', 'Não agrupar'], ...columns.map((name): [string, string] => [name, name])]}
            onChange={(groupBy) => change<'table'>({ groupBy })}
          />
          <Check
            label="Somar os números (subtotal e total)"
            checked={block.props.totals}
            onChange={(totals) => change<'table'>({ totals })}
          />
          <p className="hint">O título da tabela se repete em cada página do PDF.</p>
        </>
      );
    case 'chart': {
      const numbers = data.columns.filter(({ type }) => type !== 'text').map(({ name }) => name);
      const { title, category, value, shape, order } = block.props;
      return (
        <>
          <Line label="Título" value={title} onChange={(text) => change<'chart'>({ title: text }, 'title')} />
          <Choice
            label="Comparar"
            value={category}
            options={withCurrent(category, columns)}
            onChange={(name) => change<'chart'>({ category: name })}
          />
          {numbers.length ? (
            <Choice
              label="Somando"
              value={value}
              options={withCurrent(value, numbers)}
              onChange={(name) => change<'chart'>({ value: name })}
            />
          ) : (
            <p className="warn">A planilha não tem coluna de número. Mude o formato de uma coluna em Dados.</p>
          )}
          <Choice
            label="Desenho"
            value={shape}
            options={[
              ['bars', 'Barras deitadas'],
              ['columns', 'Colunas em pé'],
            ]}
            onChange={(next) => change<'chart'>({ shape: next })}
          />
          <Choice
            label="Ordem"
            value={order}
            options={[
              ['value', 'Do maior para o menor'],
              ['sheet', 'A mesma da planilha'],
            ]}
            onChange={(next) => change<'chart'>({ order: next })}
          />
          <p className="hint">Cabem até 12 itens.</p>
        </>
      );
    }
    case 'columns':
      return (
        <WithFields names={fields.single()}>
          <Lines label="Coluna da esquerda" value={block.props.left} onChange={(left) => change<'columns'>({ left }, 'left')} />
          <Lines label="Coluna da direita" value={block.props.right} onChange={(right) => change<'columns'>({ right }, 'right')} />
        </WithFields>
      );
    case 'signature':
      return (
        <WithFields names={fields.single()}>
          <Lines
            label="Quem assina (um por linha, até 3)"
            max={500}
            value={block.props.labels}
            onChange={(labels) => change<'signature'>({ labels }, 'labels')}
          />
        </WithFields>
      );
    case 'code':
      return (
        <WithFields names={fields.single()}>
          <Line label="Conteúdo do código" value={block.props.text} onChange={(text) => change<'code'>({ text }, 'text')} />
          <Choice
            label="Tipo"
            value={block.props.kind}
            options={[
              ['code128', 'Código de barras'],
              ['qr', 'QR Code'],
            ]}
            onChange={(kind) => change<'code'>({ kind })}
          />
          <Choice
            label="Posição"
            value={block.props.align}
            options={[
              ['left', 'Esquerda'],
              ['center', 'Centro'],
              ['right', 'Direita'],
            ]}
            onChange={(align) => change<'code'>({ align })}
          />
          <p className="hint">
            {block.props.kind === 'qr' ? 'Aceita um link ou um texto curto.' : 'Até 40 letras ou números, sem acento.'}
          </p>
        </WithFields>
      );
    case 'image':
      return (
        <>
          <ImagePicker src={block.props.src} onChange={(src) => change<'image'>({ src })} />
          {block.props.src && (
            <label className="f">
              Largura na folha: {block.props.width}%
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={block.props.width}
                onChange={(event) => change<'image'>({ width: Number(event.target.value) }, 'width')}
              />
            </label>
          )}
        </>
      );
    case 'pageBreak':
      return <p className="hint">O que vem depois deste bloco começa em uma página nova.</p>;
  }
}

/** Se a coluna escolhida sumiu da planilha, ela continua na lista para a pessoa perceber. */
const withCurrent = (current: string, names: string[]): [string, string][] => [
  ...(names.includes(current) ? [] : [[current, current ? `${current} (não está na planilha)` : 'Escolha'] as [string, string]]),
  ...names.map((name): [string, string] => [name, name]),
];

type TextElement = HTMLInputElement | HTMLTextAreaElement;

/** Campos de texto com a lista de dados embaixo: um clique coloca o dado onde o cursor estava. */
function WithFields({ names, children }: { names: string[]; children: ReactNode }) {
  const last = useRef<TextElement>(null);
  const area = useRef<HTMLDivElement>(null);

  const insert = (name: string) => {
    const known = last.current;
    const target = known ?? area.current?.querySelector<TextElement>('[data-template]');
    if (!target) return;
    const start = known ? (target.selectionStart ?? target.value.length) : target.value.length;
    const end = known ? (target.selectionEnd ?? start) : start;
    const space = start && !/[\s({]/.test(target.value[start - 1]!) ? ' ' : '';
    target.setRangeText(`${space}{${name}}`, start, end, 'end');
    target.focus();
    target.dispatchEvent(new Event('input', { bubbles: true }));
  };

  return (
    <div
      ref={area}
      onFocus={({ target }) => {
        if (target.matches('[data-template]')) last.current = target as unknown as TextElement;
      }}
    >
      {children}
      <p className="hint">Clique em um dado para colocar no texto:</p>
      <div className="tags">
        {names.map((name) => (
          <button key={name} className="tag" onClick={() => insert(name)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
}

const Line = ({ label, value, onChange }: TextProps) => (
  <label className="f">
    {label}
    <input
      className="inp"
      data-template
      maxLength={500}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </label>
);

const Lines = ({ label, value, onChange, max = 10_000 }: TextProps) => (
  <label className="f">
    {label}
    <textarea data-template maxLength={max} value={value} onChange={(event) => onChange(event.target.value)} />
  </label>
);

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

const Choice = <T extends string>({ label, value, options, onChange }: ChoiceProps<T>) => (
  <label className="f">
    {label}
    <select value={value} onChange={(event) => onChange(event.target.value as T)}>
      {options.map(([option, name]) => (
        <option key={option} value={option}>
          {name}
        </option>
      ))}
    </select>
  </label>
);

const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) => (
  <label className="chk">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    <span>{label}</span>
  </label>
);

interface CheckListProps {
  label: string;
  chosen: string[];
  all: string[];
  onChange: (chosen: string[]) => void;
}

/** Primeiro os escolhidos, na ordem em que aparecem na folha. */
const CheckList = ({ label, chosen, all, onChange }: CheckListProps) => (
  <fieldset>
    <legend className="lbl">{label}</legend>
    {[...chosen, ...all.filter((name) => !chosen.includes(name))].map((name) => {
      const position = chosen.indexOf(name);
      return (
        <div className="chk" key={name}>
          <label>
            <input
              type="checkbox"
              checked={position >= 0}
              onChange={() => onChange(position < 0 ? [...chosen, name] : chosen.toSpliced(position, 1))}
            />
            <span>{name}</span>
          </label>
          {position > 0 && (
            <button
              className="btn icon quiet mini"
              aria-label={`Mover ${name} para antes`}
              title="Mover para antes"
              onClick={() => onChange(chosen.toSpliced(position, 1).toSpliced(position - 1, 0, name))}
            >
              <Icon name="up" />
            </button>
          )}
        </div>
      );
    })}
  </fieldset>
);

const MAX_IMAGE = 2_000_000;

interface ImagePickerProps {
  src: string;
  onChange: (src: string) => void;
  removable?: boolean;
}

function ImagePicker({ src, onChange, removable }: ImagePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const read = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
      return toast('Use uma imagem PNG, JPG ou WebP de até 2 MB.');
    }
    const reader = new FileReader();
    reader.onload = () => onChange(reader.result as string);
    reader.onerror = () => toast('Não conseguimos ler esta imagem.');
    reader.readAsDataURL(file);
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          read(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <div className="row">
        <button className="btn" onClick={() => input.current?.click()}>
          {src ? 'Trocar imagem' : 'Escolher imagem'}
        </button>
        {src && removable && (
          <button className="btn quiet" onClick={() => onChange('')}>
            Tirar
          </button>
        )}
      </div>
      <p className="hint">PNG, JPG ou WebP de até 2 MB.</p>
    </>
  );
}
