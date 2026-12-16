import { describe, expect, it } from 'vitest';
import { code128Symbols } from '../src/barcode.js';
import {
  Fields,
  ReadError,
  Renderer,
  TEMPLATES,
  applyMapping,
  createBlock,
  cssString,
  decodeText,
  formatValue,
  guessType,
  parseCsv,
  parseFile,
  parseJson,
  parseNumber,
  renderDocument,
  sampleRomaneio,
  splitCopies,
  suggestMapping,
  toCsv,
} from '../src/index.js';
import type { BlockType } from '../src/index.js';
import { reportInputSchema } from '../src/schema.js';

const template = (id: string) => TEMPLATES.find((item) => item.id === id)!.create();

describe('números', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['1.234', 1234],
    ['1234.5', 1234.5],
    ['R$ 10,90', 10.9],
    ['96,5 kg', 96.5],
    ['-3', -3],
    ['Rua 10', NaN],
    ['', NaN],
  ])('lê %j', (text, expected) => expect(parseNumber(text)).toBe(expected));

  it('escreve no formato brasileiro', () => {
    expect(formatValue('1234.5', 'money')).toBe('R$ 1.234,50');
    expect(formatValue('96,5', 'weight')).toBe('96,5 kg');
    expect(formatValue('sem peso', 'weight')).toBe('sem peso');
  });
});

describe('leitura de arquivos', () => {
  it('lê CSV com aspas, quebra de linha dentro da célula e colunas repetidas', () => {
    const { data } = parseCsv('﻿Nome,Nota,Nota\r\n"Ana ""Nina"", filha",1,2\r\n"linha 1\nlinha 2",3\r\n\r\n');
    expect(data.columns.map((column) => column.name)).toEqual(['Nome', 'Nota', 'Nota 2']);
    expect(data.rows).toEqual([
      ['Ana "Nina", filha', '1', '2'],
      ['linha 1\nlinha 2', '3', ''],
    ]);
  });

  it('lê o que escreve', () => {
    const { data } = template('romaneio');
    expect(parseCsv(toCsv(data)).data.rows).toEqual(data.rows);
  });

  it('entende windows-1252, o padrão do Excel brasileiro', () => {
    const bytes = Uint8Array.from([0x52, 0x65, 0x67, 0x69, 0xe3, 0x6f]);
    expect(decodeText(bytes)).toBe('Região');
  });

  it('lê JSON em lista ou dentro de um objeto, com dados aninhados', () => {
    const { data } = parseFile(
      new TextEncoder().encode('{"total": 2, "entregas": [{"cliente": {"nome": "Ana"}, "peso": 1.234}, {"peso": 2, "urgente": true}]}'),
      'entregas.json',
    );
    expect(data.columns).toEqual([
      { name: 'cliente nome', type: 'text' },
      { name: 'peso', type: 'weight' },
      { name: 'urgente', type: 'text' },
    ]);
    expect(data.rows).toEqual([
      ['Ana', '1,234', ''],
      ['', '2', 'Sim'],
    ]);
  });

  it('corta em 10.000 linhas e avisa quantas havia', () => {
    const { data, originalRows } = parseCsv(`a;b\n${'1;2\n'.repeat(10_050)}`);
    expect(data.rows).toHaveLength(10_000);
    expect(originalRows).toBe(10_050);
  });

  it('explica os erros em português claro', () => {
    expect(() => parseCsv('PK\u0003\u0004')).toThrow(/Excel/);
    expect(() => parseCsv('só um título')).toThrow(ReadError);
    expect(() => parseJson('{')).toThrow(/JSON/);
    expect(() => parseJson('{"a": 1}')).toThrow(/lista/);
  });

  it('não soma códigos', () => {
    expect(guessType('Pedido', ['1001', '1002'])).toBe('text');
    expect(guessType('CEP', ['95000000'])).toBe('text');
    expect(guessType('Loja', ['001', '002'])).toBe('text');
    expect(guessType('Volumes', ['8', '3'])).toBe('number');
    expect(guessType('Peso bruto', ['8,5'])).toBe('weight');
    expect(guessType('Valor', ['8,5'])).toBe('money');
  });
});

describe('ligação das colunas', () => {
  it('encontra as colunas mesmo com outros nomes', () => {
    const { doc, data } = template('romaneio');
    const incoming = parseCsv(
      'Cidade;Nota;Razão Social;Endereco;Qtd;KG;Motorista;Obs\nCanoas;77;Loja X;Rua Y;3;10,5;Bia Teste;frágil\n',
    ).data;
    const mapping = suggestMapping(doc, data, incoming);
    expect(Object.fromEntries(mapping.map((item) => [item.name, item.column]))).toEqual({
      Volumes: 'Qtd',
      Peso: 'KG',
      Destino: 'Cidade',
      Pedido: 'Nota',
      Cliente: 'Razão Social',
      Endereço: 'Endereco',
      'Nº do romaneio': '',
      Data: '',
      Motorista: 'Motorista',
      Placa: '',
      Transportadora: '',
    });
    const result = applyMapping(doc, data, incoming, mapping);
    const fields = new Fields(result.doc, result.data);
    expect(fields.text('Motorista')).toBe('Bia Teste'); // veio da planilha
    expect(fields.text('Placa')).toBe('ABC1D23'); // continua digitado
    expect(fields.text('Total de Peso')).toBe('10,5 kg');
    expect(renderDocument(result)).toContain('Loja X');
  });

  it('tira do relatório a coluna que a planilha não tem', () => {
    const { doc, data } = template('contracheque');
    const incoming = parseCsv('Funcionário;Descrição;Proventos\nAna;Salário;100\n').data;
    const result = applyMapping(doc, data, incoming, suggestMapping(doc, data, incoming));
    const html = new Renderer(new Fields(result.doc, result.data), { editing: true });
    expect(result.doc.calcs).toEqual([]);
    for (const block of result.doc.blocks) expect(html.block(block)).not.toContain('class="miss"');
  });
});

describe('modelos', () => {
  it.each(TEMPLATES.map((item) => item.id))('%s não tem campo solto e passa na conferência', (id) => {
    const input = template(id);
    const fields = new Fields(input.doc, splitCopies(input.doc, input.data)[0]!);
    const renderer = new Renderer(fields, { editing: true });
    for (const block of input.doc.blocks) {
      const html = renderer.block(block);
      expect(html).not.toContain('class="miss"');
      expect(html).not.toContain('class="empty"');
    }
    expect(reportInputSchema.parse(input)).toEqual(input);
  });

  it('soma grupos e o total do romaneio', () => {
    const { doc, data } = template('romaneio');
    const html = renderDocument({ doc, data });
    expect(html.match(/class="st"/g)).toHaveLength(3);
    expect(html).toContain('Destino: Porto Alegre');
    expect(html).toContain('<td class="n">142</td><td class="n">2.184,4 kg</td>');
  });

  it('faz uma via de contracheque por pessoa, com o líquido de cada uma', () => {
    const { doc, data } = template('contracheque');
    const html = renderDocument({ doc, data });
    expect(splitCopies(doc, data)).toHaveLength(3);
    expect(html.match(/new-page/g)!.length).toBe(3); // 2 quebras + a regra no CSS
    expect(html).toContain('R$ 4.101,74'); // Ana: 4.543,64 - 441,90
    expect(html).toContain('R$ 1.775,45'); // Bruno: 3.201,45 - 1.426,00
    expect(html).toContain('R$ 2.410,10'); // Carla: 2.600,00 - 189,90
  });

  it('desenha todo bloco novo', () => {
    const { doc, data } = template('romaneio');
    const types: BlockType[] = [
      'header', 'text', 'fields', 'table', 'chart', 'columns', 'signature', 'code', 'image', 'pageBreak',
    ];
    const renderer = new Renderer(new Fields(doc, data), { editing: true });
    for (const type of types) expect(renderer.block(createBlock(type, doc, data))).toBeTruthy();
  });

  it('aguenta 10.000 linhas', () => {
    const html = renderDocument(sampleRomaneio(10_000));
    expect(html.match(/<tr><td>/g)).toHaveLength(10_000);
  });
});

describe('segurança', () => {
  it('nunca deixa texto de fora virar HTML', () => {
    const attack = '<script>alert(1)</script><img src=x onerror=alert(1)>"\'';
    const { data } = parseCsv(`${attack};Valor\n${attack.replace(/"/g, '')};10\n`);
    const { doc } = template('romaneio');
    const column = data.columns[0]!.name;
    const html = renderDocument({
      data,
      doc: {
        ...doc,
        name: attack,
        footer: `"} </style>${attack}`,
        values: [{ name: attack, value: attack }],
        blocks: [
          { id: '1', type: 'header', props: { title: attack, subtitle: attack, side: attack, logo: '' } },
          { id: '2', type: 'fields', props: { fields: [attack], perRow: 2 } },
          { id: '3', type: 'table', props: { columns: [column], groupBy: column, totals: true } },
          { id: '4', type: 'chart', props: { title: attack, category: column, value: 'Valor', shape: 'bars', order: 'value' } },
          { id: '5', type: 'code', props: { text: attack, kind: 'code128', align: 'center' } },
          { id: '6', type: 'code', props: { text: attack, kind: 'qr', align: 'center' } },
          { id: '7', type: 'signature', props: { labels: attack } },
        ],
      },
    });
    expect(html).not.toMatch(/<script|<img/);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
  });

  it('escapa o rodapé, que vai dentro do CSS', () => {
    expect(cssString('a"}\n</style>')).toBe('"a\\22 \\7d \\a \\3c \\2f style\\3e "');
  });

  it('recusa imagem de fora, cor inválida e linha torta', () => {
    const input = template('romaneio');
    const image = (src: string) => ({
      ...input,
      doc: { ...input.doc, blocks: [{ id: '1', type: 'image', props: { src, width: 40 } }] },
    });
    expect(reportInputSchema.safeParse(image('data:image/png;base64,iVBORw0KGgo=')).success).toBe(true);
    expect(reportInputSchema.safeParse(image('https://exemplo.test/a.png')).success).toBe(false);
    expect(reportInputSchema.safeParse(image('data:image/svg+xml;base64,AAAA')).success).toBe(false);
    expect(
      reportInputSchema.safeParse({ ...input, doc: { ...input.doc, color: 'red;}' } }).success,
    ).toBe(false);
    expect(
      reportInputSchema.safeParse({ ...input, data: { ...input.data, rows: [['só uma']] } }).success,
    ).toBe(false);
  });
});

describe('código de barras', () => {
  it('calcula o dígito de verificação do Code 128', () => {
    // Valor conhecido: 55 no conjunto B.
    expect(code128Symbols('PJJ123C').at(-2)).toBe(55);
    expect(code128Symbols('000123')).toHaveLength(9);
  });
});
