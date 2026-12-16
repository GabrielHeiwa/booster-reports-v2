import { code128Svg, qrSvg, toCode128Text } from './barcode.js';
import { Fields, groupRows } from './fields.js';
import { escapeHtml, formatDecimal, formatNumber, formatValue, parseNumber } from './format.js';
import type { Block, BlockProps } from './types.js';

export interface RenderOptions {
  /** Na tela do editor: destaca o que vem dos dados, mostra dicas e corta a tabela. */
  editing?: boolean;
}

/** Linhas que a tabela mostra enquanto a pessoa edita. O PDF sai com todas. */
export const PREVIEW_ROWS = 40;
const CHART_ITEMS = 12;

const hint = (text: string) => `<div class="empty">${text}</div>`;

/**
 * Desenha os blocos em HTML. A mesma classe serve a tela e o PDF, então o que a pessoa vê é o que
 * sai. Todo texto de fora passa por `escapeHtml`: nada que venha do relatório ou da planilha vira
 * HTML de verdade.
 */
export class Renderer {
  private readonly editing: boolean;

  constructor(
    private readonly fields: Fields,
    options: RenderOptions = {},
  ) {
    this.editing = options.editing ?? false;
  }

  block(block: Block): string {
    switch (block.type) {
      case 'header':
        return this.header(block.props);
      case 'text':
        return `<div class="txt ${block.props.size}">${this.template(block.props.text) || '&nbsp;'}</div>`;
      case 'fields':
        return this.fieldGrid(block.props);
      case 'table':
        return this.table(block.props);
      case 'chart':
        return this.chart(block.props);
      case 'columns':
        return `<div class="cols"><div class="txt">${this.template(block.props.left)}</div><div class="txt">${this.template(block.props.right)}</div></div>`;
      case 'signature':
        return this.signature(block.props);
      case 'code':
        return this.code(block.props);
      case 'image':
        if (!block.props.src) return this.editing ? hint('Escolha uma imagem em Ajustes.') : '';
        return `<div class="img"><img src="${escapeHtml(block.props.src)}" alt="" style="width:${Number(block.props.width)}%"></div>`;
      case 'pageBreak':
        return this.editing ? '<div class="pb">Nova página a partir daqui</div>' : '';
    }
  }

  /** Texto com campos no meio, como "Motorista: {Motorista}". */
  template(text: string): string {
    return text
      .split(/(\{[^{}]+\})/)
      .map((part, i) => (i % 2 ? this.value(part.slice(1, -1).trim()) : escapeHtml(part)))
      .join('');
  }

  plain(text: string): string {
    return text.replace(/\{([^{}]+)\}/g, (_, name: string) => this.fields.text(name.trim()) ?? '');
  }

  private mark(html: string): string {
    return this.editing ? `<span class="v">${html}</span>` : html;
  }

  private value(name: string): string {
    const text = this.fields.text(name);
    if (text === undefined) return this.editing ? `<span class="miss">${escapeHtml(name)}?</span>` : '';
    if (!text) return this.editing ? this.mark('&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;') : '';
    return this.mark(escapeHtml(text));
  }

  private header({ title, subtitle, side, logo }: BlockProps['header']): string {
    const image = logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="">` : '';
    const below = subtitle ? `<div class="s">${this.template(subtitle)}</div>` : '';
    return `<div class="head">${image}<div class="grow"><div class="t">${this.template(title)}</div>${below}</div><div class="d txt">${this.template(side)}</div></div>`;
  }

  private fieldGrid({ fields, perRow }: BlockProps['fields']): string {
    if (!fields.length) return this.editing ? hint('Escolha os campos em Ajustes.') : '';
    const cells = fields.map((name) => `<div><small>${escapeHtml(name)}</small><b>${this.value(name) || '&nbsp;'}</b></div>`);
    return `<div class="grid" style="grid-template-columns:repeat(${Number(perRow)},1fr)">${cells.join('')}</div>`;
  }

  private table({ columns: names, groupBy, totals }: BlockProps['table']): string {
    const { fields } = this;
    const { rows } = fields.data;
    const columns = names.flatMap((name) => fields.column(name) ?? []);
    if (!columns.length) return this.editing ? hint('Escolha as colunas em Ajustes.') : '';
    const positions = columns.map((column) => fields.data.columns.indexOf(column));
    const limit = this.editing ? PREVIEW_ROWS : Infinity;
    const body: string[] = [];

    const addRow = (row: string[]) => {
      const cells = columns.map((column, i) => {
        const text = this.mark(escapeHtml(formatValue(row[positions[i]!] ?? '', column.type)));
        return column.type === 'text' ? `<td>${text}</td>` : `<td class="n">${text}</td>`;
      });
      body.push(`<tr>${cells.join('')}</tr>`);
    };

    const firstNumber = columns.findIndex((column) => column.type !== 'text');
    const addSum = (className: string, label: string, sumRows: string[][]) => {
      if (!totals || firstNumber < 0) return;
      const start = firstNumber ? `<td colspan="${firstNumber}">${label}</td>` : '';
      const cells = columns
        .slice(firstNumber)
        .map((column) =>
          column.type === 'text'
            ? '<td></td>'
            : `<td class="n">${escapeHtml(formatNumber(fields.sum(column.name, sumRows), column.type))}</td>`,
        );
      body.push(`<tr class="${className}">${start}${cells.join('')}</tr>`);
    };

    let shown = 0;
    const groupPosition = fields.data.columns.findIndex((column) => column.name === groupBy);
    if (groupPosition >= 0) {
      for (const [key, group] of groupRows(rows, groupPosition)) {
        if (shown >= limit) break;
        body.push(
          `<tr class="gr"><td colspan="${columns.length}">${escapeHtml(groupBy)}: ${this.mark(escapeHtml(key) || '(vazio)')}</td></tr>`,
        );
        const visible = group.slice(0, limit - shown);
        visible.forEach(addRow);
        shown += visible.length;
        if (visible.length === group.length) addSum('st', 'Subtotal', group);
      }
    } else {
      rows.slice(0, limit).forEach(addRow);
      shown = Math.min(rows.length, limit);
    }
    if (shown === rows.length) addSum('tt', 'Total geral', rows);

    const head = columns.map(
      (column) => `<th${column.type === 'text' ? '' : ' class="n"'}>${escapeHtml(column.name)}</th>`,
    );
    const rest = rows.length - shown;
    const more = rest > 0 ? `<div class="more">Mais ${formatDecimal(rest, 0, 0)} linhas aparecem no PDF</div>` : '';
    return `<table class="tb"><thead><tr>${head.join('')}</tr></thead><tbody>${body.join('')}</tbody></table>${more}`;
  }

  private chart({ title, category, value, shape, order }: BlockProps['chart']): string {
    const { fields } = this;
    const position = fields.data.columns.findIndex((column) => column.name === category);
    const measure = fields.column(value);
    if (position < 0 || !measure || measure.type === 'text') {
      return this.editing ? hint('Escolha o que o gráfico compara em Ajustes.') : '';
    }
    const items = groupRows(fields.data.rows, position).map(([name, rows]) => ({
      name,
      total: rows.reduce((sum, row) => sum + (parseNumber(fields.cell(row, value)) || 0), 0),
    }));
    if (order === 'value') items.sort((a, b) => b.total - a.total);
    const shown = items.slice(0, CHART_ITEMS);
    const max = Math.max(...shown.map((item) => item.total), 0) || 1;
    const size = (total: number) => Math.max((total / max) * 100, 0.5).toFixed(2);
    const label = (item: { name: string }) => escapeHtml(item.name) || '(vazio)';
    const amount = (item: { total: number }) => escapeHtml(formatNumber(item.total, measure.type));

    const drawing =
      shape === 'columns'
        ? `<div class="vbars">${shown.map((item) => `<div><span>${amount(item)}</span><i style="height:${(Number(size(item.total)) * 1.3).toFixed(1)}px"></i><em>${label(item)}</em></div>`).join('')}</div>`
        : shown
            .map(
              (item) =>
                `<div class="bar"><span>${label(item)}</span><div><i style="width:${size(item.total)}%"></i></div><b>${amount(item)}</b></div>`,
            )
            .join('');
    const which = order === 'value' ? 'maiores' : 'primeiros';
    const note =
      items.length > CHART_ITEMS ? `<small>Mostrando os ${CHART_ITEMS} ${which} de ${items.length}</small>` : '';
    return `<div class="chart"><div class="ct">${this.template(title)}</div>${drawing}${note}</div>`;
  }

  private signature({ labels }: BlockProps['signature']): string {
    const lines = labels.split('\n').filter((line) => line.trim()).slice(0, 3);
    return `<div class="sign">${lines.map((line) => `<div>${this.template(line) || '&nbsp;'}</div>`).join('')}</div>`;
  }

  private code({ text, kind, align }: BlockProps['code']): string {
    const content = this.plain(text).trim();
    const value = kind === 'qr' ? content.slice(0, 500) : toCode128Text(content);
    if (!value) return this.editing ? hint('O código está vazio. Escolha o conteúdo em Ajustes.') : '';
    const drawing = kind === 'qr' ? qrSvg(value) : `${code128Svg(value)}<div>${escapeHtml(value)}</div>`;
    return `<div class="code ${align}">${drawing}</div>`;
  }
}
