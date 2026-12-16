import { ROW_COUNT, totalOf } from './fields.js';
import { parseCsv } from './parse.js';
import type { Block, BlockOf, BlockProps, BlockType, Dataset, ReportDoc, ReportInput } from './types.js';

export const newId = (): string => Math.random().toString(36).slice(2, 10);

const block = <T extends BlockType>(type: T, props: BlockProps[T]): Block =>
  ({ id: newId(), type, props }) as BlockOf<T> as Block;

export const BLOCK_NAMES: Record<BlockType, string> = {
  header: 'Cabeçalho',
  text: 'Texto',
  fields: 'Quadro de campos',
  table: 'Tabela',
  chart: 'Gráfico',
  columns: 'Duas colunas',
  signature: 'Assinatura',
  code: 'Código de barras',
  image: 'Imagem',
  pageBreak: 'Quebra de página',
};

/** Bloco novo já preenchido com o que der para adivinhar dos dados. */
export function createBlock(type: BlockType, doc: ReportDoc, data: Dataset): Block {
  const names = data.columns.map((column) => column.name);
  const firstText = data.columns.find((column) => column.type === 'text')?.name ?? names[0] ?? '';
  const firstNumber = data.columns.find((column) => column.type !== 'text')?.name ?? '';
  const defaults: BlockProps = {
    header: { title: 'Título do relatório', subtitle: '', side: '', logo: '' },
    text: { text: 'Escreva aqui.', size: 'normal' },
    fields: { fields: doc.values.slice(0, 4).map((value) => value.name), perRow: 4 },
    table: { columns: names.slice(0, 6), groupBy: '', totals: true },
    chart: { title: 'Gráfico', category: firstText, value: firstNumber, shape: 'bars', order: 'value' },
    columns: { left: 'Texto da esquerda.', right: 'Texto da direita.' },
    signature: { labels: 'Assinatura' },
    code: { text: doc.values[0] ? `{${doc.values[0].name}}` : '123456', kind: 'code128', align: 'center' },
    image: { src: '', width: 40 },
    pageBreak: {},
  };
  return block(type, defaults[type]);
}

const example = (file: string, csv: string): Dataset => ({ ...parseCsv(csv, file).data, example: true });

const base = {
  color: '#1f5c4d',
  footer: 'Documento de exemplo com dados fictícios',
  pageNumbers: true,
  landscape: false,
  repeatBy: '',
  values: [],
  calcs: [],
} satisfies Partial<ReportDoc>;

const ROMANEIO = `Destino;Pedido;Cliente;Endereço;Volumes;Peso
Novo Hamburgo;1001;Mercado Aurora;Rua das Amostras, 120;8;96,5
Novo Hamburgo;1002;Padaria Trigo Bom;Av. Modelo, 45;3;31,2
Novo Hamburgo;1003;Loja Vila Nova;Rua Exemplo, 880;12;148
Novo Hamburgo;1004;Bazar Central;Rua do Teste, 17;5;42,8
Novo Hamburgo;1005;Farmácia Saúde Já;Av. Modelo, 310;2;9,4
Caxias do Sul;1006;Mercado Serra;Rua das Amostras, 700;15;212,6
Caxias do Sul;1007;Ferragens Norte;Av. Fictícia, 1500;9;301,5
Caxias do Sul;1008;Loja Altitude;Rua do Teste, 233;4;28,9
Caxias do Sul;1009;Restaurante Polenta;Av. Fictícia, 78;7;84
Caxias do Sul;1010;Casa do Vinho;Rua Exemplo, 404;18;254,7
Porto Alegre;1011;Mercado Beira-Rio;Av. Modelo, 2020;22;318,4
Porto Alegre;1012;Café Esquina;Rua Exemplo, 11;2;12,7
Porto Alegre;1013;Livraria Página;Rua das Amostras, 356;11;133
Porto Alegre;1014;Pet Shop Focinho;Av. Fictícia, 640;6;88,2
Porto Alegre;1015;Clínica Bem-Estar;Rua do Teste, 72;4;19,6
Porto Alegre;1016;Construtora Alicerce;Av. Modelo, 5100;14;402,9
`;

const CONTRACHEQUE = `Funcionário;Cargo;Código;Descrição;Referência;Proventos;Descontos
Ana Exemplo;Analista de logística;001;Salário base;30 dias;4200,00;
Ana Exemplo;Analista de logística;015;Horas extras 50%;12 h;343,64;
Ana Exemplo;Analista de logística;110;Vale-transporte;6%;;252,00
Ana Exemplo;Analista de logística;120;Plano de saúde;Mensal;;189,90
Bruno Modelo;Motorista;001;Salário base;30 dias;3100,00;
Bruno Modelo;Motorista;020;Adicional noturno;18 h;101,45;
Bruno Modelo;Motorista;110;Vale-transporte;6%;;186,00
Bruno Modelo;Motorista;130;Adiantamento;40%;;1240,00
Carla Amostra;Conferente;001;Salário base;30 dias;2450,00;
Carla Amostra;Conferente;030;Prêmio de assiduidade;Mensal;150,00;
Carla Amostra;Conferente;120;Plano de saúde;Mensal;;189,90
`;

const VENDAS = `Vendedor;Data;Cliente;Produto;Região;Quantidade;Valor
Ana Exemplo;02/12/2026;Mercado Aurora;Café em grãos 1 kg;Sul;24;1533,60
Ana Exemplo;03/12/2026;Padaria Trigo Bom;Farinha especial 5 kg;Sul;40;1196,00
Ana Exemplo;07/12/2026;Hotel Litoral;Açúcar orgânico 1 kg;Sudeste;60;894,00
Ana Exemplo;09/12/2026;Bazar Central;Chá de hortelã;Sul;35;416,50
Bruno Modelo;01/12/2026;Restaurante Polenta;Azeite extravirgem 500 ml;Sul;48;1915,20
Bruno Modelo;04/12/2026;Empório Paulista;Café em grãos 1 kg;Sudeste;80;5112,00
Bruno Modelo;10/12/2026;Café Esquina;Chocolate 70%;Sul;30;567,00
Carla Amostra;02/12/2026;Mercado do Porto;Azeite extravirgem 500 ml;Nordeste;36;1436,40
Carla Amostra;05/12/2026;Pousada Maré;Café em grãos 1 kg;Nordeste;20;1278,00
Carla Amostra;08/12/2026;Empório Paulista;Chocolate 70%;Sudeste;90;1701,00
Carla Amostra;11/12/2026;Mercado do Porto;Farinha especial 5 kg;Nordeste;55;1644,50
`;

const RESUMO = `Mês;Área;Receita;Despesa
Julho;Transporte;182000;121400
Julho;Armazenagem;74500;48200
Julho;Serviços;31200;19800
Agosto;Transporte;191300;126900
Agosto;Armazenagem;76100;47900
Agosto;Serviços;35400;21100
Setembro;Transporte;176800;119500
Setembro;Armazenagem;79900;50300
Setembro;Serviços;38700;22600
Outubro;Transporte;204500;131800
Outubro;Armazenagem;81200;51700
Outubro;Serviços;40100;23900
Novembro;Transporte;218900;139200
Novembro;Armazenagem;83600;52400
Novembro;Serviços;43800;25300
Dezembro;Transporte;231400;146700
Dezembro;Armazenagem;85200;53100
Dezembro;Serviços;47500;27200
`;

export interface Template {
  id: string;
  name: string;
  description: string;
  create: () => ReportInput;
}

export const TEMPLATES: Template[] = [
  {
    id: 'romaneio',
    name: 'Romaneio de carga',
    description: 'Entregas por destino, volumes, peso e assinatura',
    create: () => ({
      data: example('romaneio-exemplo.csv', ROMANEIO),
      doc: {
        ...base,
        name: 'Romaneio de carga',
        values: [
          { name: 'Nº do romaneio', value: '000123' },
          { name: 'Data', value: '16/12/2026' },
          { name: 'Motorista', value: 'Carlos Exemplo' },
          { name: 'Placa', value: 'ABC1D23' },
          { name: 'Transportadora', value: 'Transportes Modelo' },
        ],
        blocks: [
          block('header', {
            title: 'Romaneio de carga',
            subtitle: '{Transportadora}',
            side: 'Nº {Nº do romaneio}\n{Data}',
            logo: '',
          }),
          block('fields', {
            fields: ['Motorista', 'Placa', totalOf('Volumes'), totalOf('Peso')],
            perRow: 4,
          }),
          block('table', {
            columns: ['Pedido', 'Cliente', 'Endereço', 'Volumes', 'Peso'],
            groupBy: 'Destino',
            totals: true,
          }),
          block('text', { text: 'Recebi os volumes acima conferidos e em perfeito estado.', size: 'normal' }),
          block('signature', { labels: '{Motorista}\nRecebedor' }),
          block('code', { text: '{Nº do romaneio}', kind: 'code128', align: 'center' }),
        ],
      },
    }),
  },
  {
    id: 'contracheque',
    name: 'Contracheque',
    description: 'Uma via por pessoa, com proventos, descontos e líquido',
    create: () => ({
      data: example('contracheque-exemplo.csv', CONTRACHEQUE),
      doc: {
        ...base,
        name: 'Contracheque',
        color: '#1f3f8c',
        pageNumbers: false,
        repeatBy: 'Funcionário',
        values: [
          { name: 'Empresa', value: 'Transportes Modelo Ltda.' },
          { name: 'Mês de referência', value: 'Dezembro de 2026' },
        ],
        calcs: [
          { name: 'Valor líquido', a: totalOf('Proventos'), op: '-', b: totalOf('Descontos'), type: 'money' },
        ],
        blocks: [
          block('header', {
            title: 'Recibo de pagamento',
            subtitle: '{Empresa}',
            side: '{Mês de referência}',
            logo: '',
          }),
          block('fields', { fields: ['Funcionário', 'Cargo'], perRow: 2 }),
          block('table', {
            columns: ['Código', 'Descrição', 'Referência', 'Proventos', 'Descontos'],
            groupBy: '',
            totals: false,
          }),
          block('fields', {
            fields: [totalOf('Proventos'), totalOf('Descontos'), 'Valor líquido'],
            perRow: 3,
          }),
          block('text', { text: 'Declaro que recebi o valor líquido deste recibo.', size: 'normal' }),
          block('signature', { labels: '{Funcionário}\nData' }),
        ],
      },
    }),
  },
  {
    id: 'vendas',
    name: 'Vendas com subtotais',
    description: 'Vendas por vendedor, com gráfico por região',
    create: () => ({
      data: example('vendas-exemplo.csv', VENDAS),
      doc: {
        ...base,
        name: 'Vendas com subtotais',
        color: '#8a2f3c',
        values: [{ name: 'Período', value: '1 a 15 de dezembro de 2026' }],
        calcs: [
          { name: 'Valor médio por venda', a: totalOf('Valor'), op: '/', b: ROW_COUNT, type: 'money' },
        ],
        blocks: [
          block('header', { title: 'Relatório de vendas', subtitle: '{Período}', side: '', logo: '' }),
          block('fields', { fields: [totalOf('Valor'), ROW_COUNT, 'Valor médio por venda'], perRow: 3 }),
          block('chart', {
            title: 'Vendas por região',
            category: 'Região',
            value: 'Valor',
            shape: 'bars',
            order: 'value',
          }),
          block('table', {
            columns: ['Data', 'Cliente', 'Produto', 'Quantidade', 'Valor'],
            groupBy: 'Vendedor',
            totals: true,
          }),
        ],
      },
    }),
  },
  {
    id: 'resumo',
    name: 'Resumo gerencial',
    description: 'Números e gráficos do semestre em uma página',
    create: () => ({
      data: example('resumo-exemplo.csv', RESUMO),
      doc: {
        ...base,
        name: 'Resumo gerencial',
        color: '#2c343b',
        values: [{ name: 'Período', value: 'Segundo semestre de 2026' }],
        calcs: [
          { name: 'Resultado', a: totalOf('Receita'), op: '-', b: totalOf('Despesa'), type: 'money' },
        ],
        blocks: [
          block('header', { title: 'Resumo gerencial', subtitle: '{Período}', side: '', logo: '' }),
          block('fields', { fields: [totalOf('Receita'), totalOf('Despesa'), 'Resultado'], perRow: 3 }),
          block('chart', {
            title: 'Receita por mês',
            category: 'Mês',
            value: 'Receita',
            shape: 'columns',
            order: 'sheet',
          }),
          block('chart', {
            title: 'Receita por área',
            category: 'Área',
            value: 'Receita',
            shape: 'bars',
            order: 'value',
          }),
          block('chart', {
            title: 'Despesa por área',
            category: 'Área',
            value: 'Despesa',
            shape: 'bars',
            order: 'value',
          }),
          block('text', { text: 'Observações:', size: 'normal' }),
        ],
      },
    }),
  },
];

export const blankReport = (): ReportInput => {
  const { data, doc } = TEMPLATES[0]!.create();
  return { data, doc: { ...doc, name: 'Relatório sem nome', footer: '', values: [], blocks: [] } };
};

/** Romaneio com quantas linhas for preciso, para os testes de carga e a demonstração da fila. */
export function sampleRomaneio(rows: number, number = '000123'): ReportInput {
  const { data, doc } = TEMPLATES[0]!.create();
  const base = data.rows;
  const destinations = Math.max(1, Math.ceil(rows / 80));
  return {
    doc: { ...doc, values: doc.values.map((value, i) => (i ? value : { ...value, value: number })) },
    data: {
      ...data,
      rows: Array.from({ length: rows }, (_, i) => {
        const [, , client, address, volumes, weight] = base[i % base.length]!;
        const destination = `Cidade Exemplo ${String(Math.floor((i * destinations) / rows) + 1).padStart(2, '0')}`;
        return [destination, String(1001 + i), client!, address!, volumes!, weight!];
      }),
    },
  };
}
