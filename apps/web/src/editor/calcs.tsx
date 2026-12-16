import { type Calc, type CalcOp, type ColumnType, Fields, parseNumber } from '@booster/core';
import { useState } from 'react';
import { Icon } from '../icons.js';
import { setDoc, toast, useStore } from '../store.js';
import { COLUMN_TYPES } from './data-panel.js';

const OPERATIONS: [CalcOp, string][] = [
  ['+', 'mais'],
  ['-', 'menos'],
  ['*', 'vezes'],
  ['/', 'dividido por'],
];

/** Contas entre totais, como "Valor líquido = Total de Proventos menos Total de Descontos". */
export function Calcs() {
  const { doc, data } = useStore((state) => state.report!);
  const [draft, setDraft] = useState<Calc | null>(null);
  const fields = new Fields(doc, data);
  const operands = [
    ...fields.numeric(),
    ...doc.values.map(({ name }) => name).filter((name) => !Number.isNaN(parseNumber(fields.text(name) ?? ''))),
  ];

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.replace(/[{}]/g, '').trim();
    if (!name) return;
    if (fields.text(name) !== undefined) return toast(`Já existe um dado chamado ${name}.`);
    setDoc({ calcs: [...doc.calcs, { ...draft, name }] });
    setDraft(null);
  };
  const part = (change: Partial<Calc>) => setDraft((current) => current && { ...current, ...change });

  return (
    <div className="sec">
      <h2>Contas</h2>
      <p>Some, subtraia, multiplique ou divida os totais.</p>
      <ul className="vals">
        {doc.calcs.map((calc, i) => (
          <li key={calc.name}>
            <span className="tag">{calc.name}</span>
            <button
              className="btn icon quiet mini"
              aria-label={`Excluir ${calc.name}`}
              title="Excluir"
              onClick={() => setDoc({ calcs: doc.calcs.filter((_, other) => other !== i) })}
            >
              <Icon name="remove" />
            </button>
            <small>
              {calc.a} {OPERATIONS.find(([op]) => op === calc.op)![1]} {calc.b}
              <br />
              Resultado: <b>{fields.text(calc.name)}</b>
            </small>
          </li>
        ))}
      </ul>
      {draft ? (
        <form onSubmit={add}>
          <label className="f">
            Nome da conta
            <input
              className="inp"
              autoFocus
              maxLength={120}
              value={draft.name}
              onChange={(event) => part({ name: event.target.value })}
            />
          </label>
          <Choice label="Pegar" value={draft.a} options={operands} onChange={(a) => part({ a })} />
          <label className="f">
            Fazer
            <select value={draft.op} onChange={(event) => part({ op: event.target.value as CalcOp })}>
              {OPERATIONS.map(([op, name]) => (
                <option key={op} value={op}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Choice label="Com" value={draft.b} options={operands} onChange={(b) => part({ b })} />
          <label className="f">
            Mostrar como
            <select value={draft.type} onChange={(event) => part({ type: event.target.value as ColumnType })}>
              {COLUMN_TYPES.filter(([type]) => type !== 'text').map(([type, name]) => (
                <option key={type} value={type}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button className="btn" disabled={!draft.name.trim()}>
              Criar conta
            </button>
            <button type="button" className="btn quiet" onClick={() => setDraft(null)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        doc.calcs.length < 30 && (
          <button
            className="btn full"
            onClick={() =>
              setDraft({
                name: '',
                a: operands[0]!,
                op: '-',
                b: operands[1] ?? operands[0]!,
                type: data.columns.find((column) => column.type !== 'text')?.type ?? 'number',
              })
            }
          >
            <Icon name="plus" />
            Nova conta
          </button>
        )
      )}
    </div>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}

const Choice = ({ label, value, options, onChange }: ChoiceProps) => (
  <label className="f">
    {label}
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  </label>
);
