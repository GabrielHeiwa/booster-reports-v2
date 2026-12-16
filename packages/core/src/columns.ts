import { normalizeName, parseNumber } from './format.js';
import type { BlockProps, ColumnType, Dataset, ReportDoc } from './types.js';

/** Nomes que parecem número, mas são identificação: somar ou formatar seria errado. */
const IDENTIFIERS =
  /^(pedido|nota|nf|id|codigo|cod|numero|nr|no|cep|cpf|cnpj|telefone|fone|celular|placa|matricula|ano|referencia)/;

export function guessType(name: string, values: string[]): ColumnType {
  const sample = values.filter(Boolean).slice(0, 60);
  if (!sample.length) return 'text';
  if (sample.some((value) => Number.isNaN(parseNumber(value)) || /^0\d/.test(value))) return 'text';
  const key = normalizeName(name);
  if (IDENTIFIERS.test(key)) return 'text';
  if (/peso|kg/.test(key)) return 'weight';
  if (/valor|preco|receita|despesa|custo|provento|desconto|salario|faturamento/.test(key)) return 'money';
  if (sample.some((value) => value.includes('R$'))) return 'money';
  return 'number';
}

/** Outros nomes comuns para as colunas dos modelos. */
const SYNONYMS: Record<string, string[]> = {
  destino: ['cidade', 'municipio', 'localidade', 'praca'],
  pedido: ['nota', 'nf', 'notafiscal', 'documento', 'numero'],
  cliente: ['destinatario', 'razaosocial', 'nome', 'recebedor'],
  endereco: ['rua', 'logradouro', 'local'],
  volumes: ['volume', 'vol', 'vols', 'qtd', 'quantidade', 'caixas'],
  peso: ['kg', 'pesokg', 'pesobruto'],
  motorista: ['condutor', 'entregador'],
  placa: ['veiculo', 'placadoveiculo'],
  transportadora: ['transportador'],
  funcionario: ['colaborador', 'empregado', 'nome'],
  cargo: ['funcao'],
  codigo: ['cod', 'rubrica', 'evento'],
  descricao: ['historico', 'verba'],
  proventos: ['provento', 'vencimentos', 'creditos'],
  descontos: ['desconto', 'debitos'],
  vendedor: ['representante', 'consultor'],
  produto: ['item', 'mercadoria'],
  regiao: ['estado', 'uf'],
  quantidade: ['qtd', 'qtde', 'unidades'],
  valor: ['total', 'preco', 'valortotal', 'faturamento'],
  area: ['setor', 'departamento', 'centrodecusto'],
  mes: ['periodo', 'competencia'],
  receita: ['faturamento', 'entrada', 'entradas'],
  despesa: ['custo', 'saida', 'saidas', 'gasto'],
};

const FIELD = /\{([^{}]+)\}/g;
const TOTAL = 'Total de ';

const fieldsInText = (text: string): string[] => [...text.matchAll(FIELD)].map((match) => match[1]!.trim());

/** Todos os campos que o relatório usa, na ordem em que aparecem. */
export function usedFields(doc: ReportDoc): string[] {
  const names: string[] = [doc.repeatBy, ...fieldsInText(doc.footer)];
  for (const block of doc.blocks) {
    const { type, props } = block;
    if (type === 'header') names.push(...fieldsInText(`${props.title} ${props.subtitle} ${props.side}`));
    if (type === 'text') names.push(...fieldsInText(props.text));
    if (type === 'fields') names.push(...props.fields);
    if (type === 'table') names.push(props.groupBy, ...props.columns);
    if (type === 'chart') names.push(props.category, props.value, ...fieldsInText(props.title));
    if (type === 'columns') names.push(...fieldsInText(`${props.left} ${props.right}`));
    if (type === 'signature') names.push(...fieldsInText(props.labels));
    if (type === 'code') names.push(...fieldsInText(props.text));
  }
  for (const calc of doc.calcs) if (names.includes(calc.name)) names.push(calc.a, calc.b);
  for (const value of doc.values) if (value.column && names.includes(value.name)) names.push(value.column);
  return [...new Set(names.filter(Boolean).map((name) => (name.startsWith(TOTAL) ? name.slice(TOTAL.length) : name)))];
}

export interface MappingItem {
  /** Nome que o relatório usa. */
  name: string;
  /** `column`: coluna da planilha. `value`: dado avulso, que também pode ser digitado. */
  kind: 'column' | 'value';
  /** Coluna escolhida na planilha nova, ou vazio. */
  column: string;
}

/** Liga o que o relatório usa às colunas da planilha nova. */
export function suggestMapping(doc: ReportDoc, current: Dataset, incoming: Dataset): MappingItem[] {
  const used = usedFields(doc);
  const items: MappingItem[] = [
    ...used
      .filter((name) => current.columns.some((column) => column.name === name))
      .map((name): MappingItem => ({ name, kind: 'column', column: '' })),
    ...doc.values.map((value): MappingItem => ({ name: value.name, kind: 'value', column: '' })),
  ];
  const free = new Set(incoming.columns.map((column) => column.name));
  const take = (item: MappingItem, match: (key: string) => boolean) => {
    if (item.column) return;
    const found = [...free].find((name) => match(normalizeName(name)));
    if (!found) return;
    item.column = found;
    free.delete(found);
  };
  for (const item of items) take(item, (key) => key === normalizeName(item.name));
  for (const item of items) take(item, (key) => (SYNONYMS[normalizeName(item.name)] ?? []).includes(key));
  // Parecido só vale para coluna: num dado avulso, um palpite errado passaria despercebido.
  for (const item of items.filter(({ kind }) => kind === 'column')) {
    const words = [normalizeName(item.name), ...(SYNONYMS[normalizeName(item.name)] ?? [])];
    take(item, (key) => words.some((word) => word.length > 3 && key.includes(word)));
  }
  return items;
}

/** Troca a planilha e devolve o relatório ajustado ao que ela tem. */
export function applyMapping(
  doc: ReportDoc,
  current: Dataset,
  incoming: Dataset,
  mapping: MappingItem[],
): { doc: ReportDoc; data: Dataset } {
  const renamed = new Map(
    mapping.filter((item) => item.kind === 'column' && item.column).map((item) => [item.column, item.name]),
  );
  const taken = new Set(renamed.values());
  const newName = (name: string): string => {
    const target = renamed.get(name);
    if (target) return target;
    let unique = name;
    while (taken.has(unique)) unique += ' (planilha)';
    taken.add(unique);
    return unique;
  };
  const names = new Map(incoming.columns.map((column) => [column.name, newName(column.name)]));

  const data: Dataset = {
    ...incoming,
    columns: incoming.columns.map((column) => {
      const name = names.get(column.name)!;
      const before = renamed.has(column.name) ? current.columns.find((old) => old.name === name) : undefined;
      // O formato do modelo vale, desde que a coluna nova tenha mesmo números.
      const type = before && column.type !== 'text' && before.type !== 'text' ? before.type : column.type;
      return { name, type };
    }),
  };

  const missing = new Set(
    mapping.filter((item) => item.kind === 'column' && !item.column).map((item) => item.name),
  );
  const gone = (name: string) => missing.has(name.startsWith(TOTAL) ? name.slice(TOTAL.length) : name);
  const calcs = doc.calcs.filter((calc) => !gone(calc.a) && !gone(calc.b));
  const goneCalcs = new Set(doc.calcs.filter((calc) => !calcs.includes(calc)).map((calc) => calc.name));

  return {
    data,
    doc: {
      ...doc,
      calcs,
      repeatBy: gone(doc.repeatBy) ? '' : doc.repeatBy,
      values: doc.values.map((value) => {
        const column = mapping.find((item) => item.kind === 'value' && item.name === value.name)?.column;
        return column
          ? { ...value, column: names.get(column)! }
          : { name: value.name, value: value.value };
      }),
      blocks: doc.blocks.map((block) => {
        if (block.type === 'fields') {
          const fields = block.props.fields.filter((name) => !gone(name) && !goneCalcs.has(name));
          return { ...block, props: { ...block.props, fields } };
        }
        if (block.type === 'table') {
          const props: BlockProps['table'] = {
            ...block.props,
            columns: block.props.columns.filter((name) => !gone(name)),
            groupBy: gone(block.props.groupBy) ? '' : block.props.groupBy,
          };
          return { ...block, props };
        }
        return block;
      }),
    },
  };
}
