import { type ColumnType, Fields, formatDecimal, formatValue, MAX_ROWS, toCsv } from '@booster/core';
import { useRef, useState } from 'react';
import { Icon } from '../icons.js';
import {
  addBlock,
  cancelSheet,
  mapColumn,
  type Pending,
  readSheet,
  setColumnType,
  setDoc,
  toast,
  useSheet as applySheet,
  useStore,
} from '../store.js';
import { Calcs } from './calcs.js';
import { BlockButtons } from './sheet.js';

export const COLUMN_TYPES: [ColumnType, string][] = [
  ['text', 'Texto'],
  ['number', 'Número'],
  ['weight', 'Peso (kg)'],
  ['money', 'Dinheiro (R$)'],
];

export function DataPanel() {
  const pending = useStore((state) => state.pending);
  const panel = useStore((state) => state.panel);
  if (pending) return <Mapping pending={pending} />;
  return (
    <>
      <div className="ph">
        <div className="seg" role="group" aria-label="Dados ou blocos">
          <button aria-pressed={panel === 'data'} onClick={() => useStore.setState({ panel: 'data' })}>
            Dados
          </button>
          <button aria-pressed={panel === 'blocks'} onClick={() => useStore.setState({ panel: 'blocks' })}>
            Blocos
          </button>
        </div>
      </div>
      {panel === 'blocks' ? (
        <div className="sec">
          <h2>Adicionar à folha</h2>
          <p>Clique ou arraste para o lugar certo.</p>
          <div className="pal">
            <BlockButtons draggable onPick={(type) => addBlock(type)} />
          </div>
        </div>
      ) : (
        <>
          <SheetFile />
          <Values />
          <Columns />
          <Calcs />
        </>
      )}
    </>
  );
}

function SheetFile() {
  const data = useStore((state) => state.report!.data);
  const input = useRef<HTMLInputElement>(null);
  const downloadExample = () => {
    const url = URL.createObjectURL(new Blob([toCsv(data)], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = data.file;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
  };
  return (
    <div className="sec">
      <h2>Planilha</h2>
      <p>{data.example ? 'Você está vendo dados de exemplo.' : 'Estes são os seus dados.'}</p>
      <div className="file">
        <Icon name="file" />
        <span>
          <b title={data.file}>{data.file}</b>
          <small>
            {formatDecimal(data.rows.length, 0, 0)} linhas, {data.columns.length} colunas
          </small>
        </span>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept=".csv,.tsv,.txt,.json,text/csv,application/json"
        onChange={(event) => {
          void readSheet(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button className={data.example ? 'btn full pri' : 'btn full'} onClick={() => input.current?.click()}>
        {data.example ? 'Usar a minha planilha' : 'Trocar planilha'}
      </button>
      <p className="hint">Arquivo CSV ou JSON. No Excel: Salvar como, CSV.</p>
      {data.example && (
        <button className="link" onClick={downloadExample}>
          Baixar planilha de exemplo
        </button>
      )}
    </div>
  );
}

function Values() {
  const { doc, data } = useStore((state) => state.report!);
  const [name, setName] = useState('');
  const { values } = doc;
  const update = (index: number, part: { value?: string; column?: string }, typing?: string) =>
    setDoc(
      {
        values: values.map((item, i) => {
          if (i !== index) return item;
          const { column, ...rest } = { ...item, ...part };
          return column ? { ...rest, column } : rest;
        }),
      },
      typing,
    );
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = name.replace(/[{}]/g, '').trim();
    if (!clean) return;
    if (new Fields(doc, data).text(clean) !== undefined) return toast(`Já existe um dado chamado ${clean}.`);
    setDoc({ values: [...values, { name: clean, value: '' }] });
    setName('');
  };
  return (
    <div className="sec">
      <h2>Dados do relatório</h2>
      <p>Digite, ou escolha de qual coluna da planilha vem.</p>
      <ul className="vals">
        {values.map((item, i) => {
          const column = data.columns.findIndex((candidate) => candidate.name === item.column);
          const type = data.columns[column]?.type ?? 'text';
          return (
            <li key={item.name}>
              <span className="tag">{item.name}</span>
              <button
                className="btn icon quiet mini"
                aria-label={`Excluir ${item.name}`}
                title="Excluir"
                onClick={() => setDoc({ values: values.filter((_, other) => other !== i) })}
              >
                <Icon name="remove" />
              </button>
              <input
                className="inp"
                aria-label={item.name}
                maxLength={2000}
                disabled={Boolean(item.column)}
                value={item.column ? formatValue(data.rows[0]?.[column] ?? '', type) : item.value}
                onChange={(event) => update(i, { value: event.target.value }, `value${i}`)}
              />
              <select
                aria-label={`De onde vem ${item.name}`}
                value={item.column ?? ''}
                onChange={(event) => update(i, { column: event.target.value })}
              >
                <option value="">Digitar</option>
                <optgroup label="Da planilha">
                  {data.columns.map((candidate) => (
                    <option key={candidate.name}>{candidate.name}</option>
                  ))}
                </optgroup>
              </select>
            </li>
          );
        })}
      </ul>
      {values.length < 60 && (
        <form className="row tight" onSubmit={add}>
          <input
            className="inp"
            placeholder="Nome do novo dado"
            aria-label="Nome do novo dado"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button className="btn" disabled={!name.trim()}>
            Adicionar
          </button>
        </form>
      )}
    </div>
  );
}

function Columns() {
  const data = useStore((state) => state.report!.data);
  const marks = useStore((state) => state.marks);
  return (
    <div className="sec">
      <h2>Colunas da planilha</h2>
      <p>Diga como cada uma deve aparecer.</p>
      <ul className="fl">
        {data.columns.map((column, i) => (
          <li key={column.name}>
            <span>
              <span className="tag">{column.name}</span>
              <small>{data.rows[0]?.[i]}</small>
            </span>
            <select
              aria-label={`Formato de ${column.name}`}
              value={column.type}
              onChange={(event) => setColumnType(i, event.target.value as ColumnType)}
            >
              {COLUMN_TYPES.map(([type, name]) => (
                <option key={type} value={type}>
                  {name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <label className="chk">
        <input
          type="checkbox"
          checked={marks}
          onChange={(event) => useStore.setState({ marks: event.target.checked })}
        />
        <span>Destacar na folha o que vem dos dados</span>
      </label>
    </div>
  );
}

function Mapping({ pending: { incoming, originalRows, mapping } }: { pending: Pending }) {
  const example = (name: string) => {
    const position = incoming.columns.findIndex((column) => column.name === name);
    return incoming.rows[0]?.[position] || '(vazio)';
  };
  const group = (kind: 'column' | 'value') =>
    mapping.map((item, i) =>
      item.kind === kind ? (
        <label className="f" key={item.name}>
          <span className="tag">{item.name}</span>
          <select value={item.column} onChange={(event) => mapColumn(i, event.target.value)}>
            <option value="">{kind === 'column' ? 'Não tenho esta coluna' : 'Digitar'}</option>
            {incoming.columns.map((column) => (
              <option key={column.name}>{column.name}</option>
            ))}
          </select>
          {item.column ? (
            <span className="hint">Exemplo: {example(item.column)}</span>
          ) : (
            kind === 'column' && <span className="warn">Vai sair do relatório se ficar sem coluna.</span>
          )}
        </label>
      ) : null,
    );
  return (
    <>
      <div className="sec">
        <h2>Confira as colunas</h2>
        <p>
          Ligamos o que o relatório usa às colunas de <b>{incoming.file}</b> (
          {formatDecimal(originalRows, 0, 0)} linhas).
        </p>
        {group('column')}
        {originalRows > MAX_ROWS && (
          <p className="warn">
            A planilha tem mais de {formatDecimal(MAX_ROWS, 0, 0)} linhas. Vamos usar as primeiras.
          </p>
        )}
      </div>
      {mapping.some((item) => item.kind === 'value') && (
        <div className="sec">
          <h2>Dados do relatório</h2>
          <p>Se estiverem na planilha, escolha a coluna. Vale a primeira linha.</p>
          {group('value')}
        </div>
      )}
      <div className="sec stack last">
        <button className="btn pri" onClick={applySheet}>
          Usar esta planilha
        </button>
        <button className="btn" onClick={cancelSheet}>
          Cancelar
        </button>
      </div>
    </>
  );
}
