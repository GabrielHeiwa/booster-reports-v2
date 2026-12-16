import type { ColumnType } from './types.js';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/** Compara nomes sem ligar para acento, maiúscula, espaço ou pontuação. */
export const normalizeName = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Lê números no jeito brasileiro ("1.234,5", "R$ 10", "96,5 kg") e no internacional ("1234.5"). */
export function parseNumber(value: string): number {
  let text = value.replace(/R\$|kg|\s/gi, '');
  if (!text) return NaN;
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  return /^-?\d*\.?\d+$/.test(text) ? Number(text) : NaN;
}

// Criar um Intl.NumberFormat é caro; em 10.000 linhas isso aparece no tempo do PDF.
const formatters = new Map<string, Intl.NumberFormat>();

export function formatDecimal(value: number, min: number, max: number): string {
  const key = `${min}:${max}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
    formatters.set(key, formatter);
  }
  return formatter.format(value);
}

export function formatNumber(value: number, type: ColumnType): string {
  if (!Number.isFinite(value)) return '';
  // Evita "-0" quando a soma em ponto flutuante fica um fio abaixo de zero.
  const clean = Math.abs(value) < 1e-9 ? 0 : value;
  if (type === 'weight') return `${formatDecimal(clean, 1, 2)} kg`;
  if (type === 'money') return `R$ ${formatDecimal(clean, 2, 2)}`;
  return formatDecimal(clean, 0, 2);
}

export function formatValue(value: string, type: ColumnType): string {
  if (type === 'text') return value;
  const number = parseNumber(value);
  return Number.isNaN(number) ? value : formatNumber(number, type);
}
