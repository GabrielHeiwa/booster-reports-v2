import { formatNumber, formatValue, parseNumber } from './format.js';
import type { Calc, Column, Dataset, ReportDoc } from './types.js';

export const ROW_COUNT = 'Quantidade de linhas';
const TOTAL = 'Total de ';
export const totalOf = (column: string): string => TOTAL + column;

/** Tudo que um bloco precisa para se desenhar: o relatório, os dados e as contas já feitas. */
export class Fields {
  private readonly positions: Map<string, number>;
  private readonly sums = new Map<string, number>();

  constructor(
    readonly doc: ReportDoc,
    readonly data: Dataset,
  ) {
    this.positions = new Map(data.columns.map((column, i) => [column.name, i]));
  }

  column(name: string): Column | undefined {
    const position = this.positions.get(name);
    return position === undefined ? undefined : this.data.columns[position];
  }

  cell(row: string[], name: string): string {
    const position = this.positions.get(name);
    return position === undefined ? '' : (row[position] ?? '');
  }

  sum(name: string, rows: string[][] = this.data.rows): number {
    const whole = rows === this.data.rows;
    const known = whole ? this.sums.get(name) : undefined;
    if (known !== undefined) return known;
    let total = 0;
    for (const row of rows) total += parseNumber(this.cell(row, name)) || 0;
    if (whole) this.sums.set(name, total);
    return total;
  }

  /** Texto pronto do campo. `undefined` quando o campo não existe. */
  text(name: string): string | undefined {
    const manual = this.doc.values.find((value) => value.name === name);
    if (manual) return manual.column ? this.firstRow(manual.column) : manual.value;
    const calc = this.doc.calcs.find((item) => item.name === name);
    if (calc) return this.calculate(calc);
    const total = this.totalColumn(name);
    if (total) return formatNumber(this.sum(total.name), total.type);
    if (name === ROW_COUNT) return formatNumber(this.data.rows.length, 'number');
    return this.firstRow(name);
  }

  /** Campos que fazem sentido fora da tabela, porque têm um valor só. */
  single(): string[] {
    const { doc, data } = this;
    const constant = data.columns.filter(
      (column, i) =>
        column.type === 'text' && data.rows.length > 1 && data.rows.every((row) => row[i] === data.rows[0]![i]),
    );
    return [
      ...new Set([
        ...doc.values.map((value) => value.name),
        ...constant.map((column) => column.name),
        ...doc.calcs.map((calc) => calc.name),
        ...this.numeric(),
      ]),
    ];
  }

  /** Campos que podem entrar em uma conta. */
  numeric(): string[] {
    return [
      ...this.data.columns.filter((column) => column.type !== 'text').map((column) => totalOf(column.name)),
      ROW_COUNT,
    ];
  }

  private firstRow(name: string): string | undefined {
    const column = this.column(name);
    if (!column) return undefined;
    const row = this.data.rows[0];
    return row ? formatValue(this.cell(row, name), column.type) : '';
  }

  private totalColumn(name: string): Column | undefined {
    if (!name.startsWith(TOTAL)) return undefined;
    const column = this.column(name.slice(TOTAL.length));
    return column?.type === 'text' ? undefined : column;
  }

  private number(name: string): number {
    const total = this.totalColumn(name);
    if (total) return this.sum(total.name);
    if (name === ROW_COUNT) return this.data.rows.length;
    const manual = this.doc.values.find((value) => value.name === name);
    return manual ? parseNumber(this.text(name) ?? '') : NaN;
  }

  private calculate({ a, op, b, type }: Calc): string {
    const left = this.number(a);
    const right = this.number(b);
    const result =
      op === '+' ? left + right : op === '-' ? left - right : op === '*' ? left * right : left / right;
    return formatNumber(result, type);
  }
}

/** Separa a planilha em vias: uma para cada valor da coluna escolhida, na ordem em que aparecem. */
export function splitCopies(doc: ReportDoc, data: Dataset): Dataset[] {
  const position = data.columns.findIndex((column) => column.name === doc.repeatBy);
  if (position < 0) return [data];
  return groupRows(data.rows, position).map(([, rows]) => ({ ...data, rows }));
}

export function groupRows(rows: string[][], position: number): [string, string[][]][] {
  const groups = new Map<string, string[][]>();
  for (const row of rows) {
    const key = row[position] ?? '';
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups];
}
