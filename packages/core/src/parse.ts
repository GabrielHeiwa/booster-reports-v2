import { guessType } from './columns.js';
import type { Dataset } from './types.js';
import { MAX_ROWS } from './types.js';

/** Erro com uma mensagem que pode ir direto para a tela. */
export class ReadError extends Error {}

export interface ReadResult {
  data: Dataset;
  /** Linhas que o arquivo tinha antes do corte no limite. */
  originalRows: number;
}

/** O Excel brasileiro costuma salvar CSV em windows-1252, não em UTF-8. */
export function decodeText(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0]!;
  const count = (delimiter: string) => firstLine.split(delimiter).length;
  return [';', '\t', ','].sort((a, b) => count(b) - count(a))[0]!;
}

function splitCsv(text: string, delimiter: string): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    line.push(cell.trim());
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (char === delimiter) endCell();
    else if (char === '\n') {
      endCell();
      lines.push(line);
      line = [];
    } else if (char !== '\r') cell += char;
  }
  if (cell || line.length) {
    endCell();
    lines.push(line);
  }
  return lines.filter((cells) => cells.some(Boolean));
}

/** Chaves são a marca de campo no texto, então não podem existir no nome da coluna. */
function cleanHeader(cells: string[]): string[] {
  const seen = new Map<string, number>();
  return cells.map((cell, i) => {
    const name = cell.replace(/[{}]/g, '').trim() || `Coluna ${i + 1}`;
    const times = (seen.get(name) ?? 0) + 1;
    seen.set(name, times);
    return times > 1 ? `${name} ${times}` : name;
  });
}

function build(file: string, header: string[], rows: string[][]): ReadResult {
  if (header.length < 2 || !rows.length) {
    throw new ReadError(
      'A planilha precisa de uma linha de títulos, com duas colunas ou mais, e ao menos uma linha de dados.',
    );
  }
  const names = cleanHeader(header);
  const kept = rows.slice(0, MAX_ROWS).map((row) => names.map((_, i) => row[i] ?? ''));
  return {
    data: {
      file,
      example: false,
      columns: names.map((name, i) => ({ name, type: guessType(name, kept.map((row) => row[i]!)) })),
      rows: kept,
    },
    originalRows: rows.length,
  };
}

export function parseCsv(text: string, file = 'planilha.csv'): ReadResult {
  const clean = text.replace(/^﻿/, '');
  if (/^PK|\u0000/.test(clean.slice(0, 200))) {
    throw new ReadError('Este arquivo é do Excel. Abra nele e use Salvar como, CSV.');
  }
  const [header, ...rows] = splitCsv(clean, detectDelimiter(clean));
  return build(file, header ?? [], rows);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** "cliente": {"nome": "Ana"} vira a coluna "cliente nome". */
function flatten(record: Record<string, unknown>, prefix = '', depth = 0): [string, string][] {
  return Object.entries(record).flatMap(([key, value]): [string, string][] => {
    const name = prefix ? `${prefix} ${key}` : key;
    if (isRecord(value) && depth < 3) return flatten(value, name, depth + 1);
    if (value === null || value === undefined) return [[name, '']];
    // Número do JSON chega com ponto decimal; a vírgula evita ler 1.234 como mil.
    if (typeof value === 'number') return [[name, String(value).replace('.', ',')]];
    if (typeof value === 'boolean') return [[name, value ? 'Sim' : 'Não']];
    return [[name, typeof value === 'string' ? value : JSON.stringify(value)]];
  });
}

export function parseJson(text: string, file = 'dados.json'): ReadResult {
  let content: unknown;
  try {
    content = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new ReadError('Este arquivo JSON está com erro e não pôde ser lido.');
  }
  // Aceita a lista direta ou a primeira lista dentro de um objeto, como {"entregas": [...]}.
  const list = Array.isArray(content)
    ? content
    : isRecord(content)
      ? Object.values(content).find((value) => Array.isArray(value) && value.some(isRecord))
      : undefined;
  if (!Array.isArray(list)) {
    throw new ReadError('O JSON precisa ter uma lista de registros, como [{"cliente": "Ana"}].');
  }
  const records = list.filter(isRecord).map((record) => new Map(flatten(record)));
  const header = [...new Set(records.slice(0, MAX_ROWS).flatMap((record) => [...record.keys()]))];
  return build(
    file,
    header,
    records.map((record) => header.map((name) => record.get(name) ?? '')),
  );
}

export function parseFile(bytes: ArrayBuffer | Uint8Array, file: string): ReadResult {
  const text = decodeText(bytes);
  const looksJson = /\.json$/i.test(file) || /^﻿?\s*[[{]/.test(text.slice(0, 50));
  return looksJson ? parseJson(text, file) : parseCsv(text, file);
}

export function toCsv(data: Dataset): string {
  const cell = (value: string) => (/[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const lines = [data.columns.map((column) => column.name), ...data.rows];
  return `﻿${lines.map((line) => line.map(cell).join(';')).join('\r\n')}\r\n`;
}
