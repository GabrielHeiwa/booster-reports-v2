import { PRINT_CSS, REPORT_CSS } from './css.js';
import { Fields, splitCopies } from './fields.js';
import { escapeHtml } from './format.js';
import { Renderer } from './render.js';
import type { ReportInput } from './types.js';

export const FONT_FILES = [
  'barlow-400-latin.woff2',
  'barlow-400-latin-ext.woff2',
  'barlow-700-latin.woff2',
  'barlow-700-latin-ext.woff2',
] as const;

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+2C60-2C7F,U+A720-A7FF';

export const fontCss = (base: string): string =>
  FONT_FILES.map(
    (file) =>
      `@font-face{font-family:Barlow;font-weight:${file.includes('700') ? 700 : 400};font-display:swap;src:url(${base}${file}) format("woff2");unicode-range:${file.includes('ext') ? LATIN_EXT : LATIN}}`,
  ).join('');

/** Dentro de uma string de CSS, escapar tudo que não é letra ou número fecha qualquer brecha. */
export const cssString = (text: string): string =>
  `"${[...text].map((char) => (/[a-z0-9]/i.test(char) ? char : `\\${char.codePointAt(0)!.toString(16)} `)).join('')}"`;

/**
 * Documento completo que vai para o motor de PDF. Não tem script, e as únicas referências externas
 * são os arquivos de fonte, que seguem junto com o pedido.
 */
export function renderDocument({ doc, data }: ReportInput): string {
  const copies = splitCopies(doc, data);
  const body = copies.map((copy, copyIndex) => {
    const renderer = new Renderer(new Fields(doc, copy));
    let breakNext = copyIndex > 0;
    const blocks: string[] = [];
    for (const block of doc.blocks) {
      if (block.type === 'pageBreak') {
        breakNext = blocks.length > 0 || copyIndex > 0;
        continue;
      }
      const html = renderer.block(block);
      if (!html) continue;
      const classes = ['blk', block.type === 'table' ? '' : 'keep', breakNext ? 'new-page' : ''];
      blocks.push(`<div class="${classes.filter(Boolean).join(' ')}">${html}</div>`);
      breakNext = false;
    }
    return blocks.join('');
  });

  const footer = new Renderer(new Fields(doc, copies[0] ?? data)).plain(doc.footer);
  const marginBox = 'font:10.5px Barlow,"DejaVu Sans",sans-serif;color:#4b5560';
  const page =
    `@page{size:A4${doc.landscape ? ' landscape' : ''};margin:12mm 12mm 17mm;` +
    (footer ? `@bottom-left{content:${cssString(footer)};${marginBox}}` : '') +
    (doc.pageNumbers
      ? `@bottom-right{content:"P\\e1 gina " counter(page) " de " counter(pages);${marginBox}}`
      : '') +
    '}';

  return (
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(doc.name)}</title>` +
    `<style>${fontCss('')}${page}${REPORT_CSS}${PRINT_CSS}</style></head>` +
    `<body><main class="paper" style="--c:${escapeHtml(doc.color)}">${body.join('')}</main></body></html>`
  );
}
