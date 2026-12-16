export type ColumnType = 'text' | 'number' | 'weight' | 'money';

export interface Column {
  name: string;
  type: ColumnType;
}

/** Uma planilha já lida. Cada linha segue a ordem de `columns`. */
export interface Dataset {
  file: string;
  example: boolean;
  columns: Column[];
  rows: string[][];
}

/** Dado avulso: digitado à mão ou trazido da primeira linha de uma coluna. */
export interface ManualValue {
  name: string;
  value: string;
  column?: string;
}

export type CalcOp = '+' | '-' | '*' | '/';

/** Conta simples entre dois campos, como "Total de Proventos - Total de Descontos". */
export interface Calc {
  name: string;
  a: string;
  op: CalcOp;
  b: string;
  type: ColumnType;
}

export type Align = 'left' | 'center' | 'right';

export interface BlockProps {
  header: { title: string; subtitle: string; side: string; logo: string };
  text: { text: string; size: 'normal' | 'title' | 'small' };
  fields: { fields: string[]; perRow: 2 | 3 | 4 };
  table: { columns: string[]; groupBy: string; totals: boolean };
  chart: {
    title: string;
    category: string;
    value: string;
    shape: 'bars' | 'columns';
    order: 'value' | 'sheet';
  };
  columns: { left: string; right: string };
  signature: { labels: string };
  code: { text: string; kind: 'code128' | 'qr'; align: Align };
  image: { src: string; width: number };
  pageBreak: Record<string, never>;
}

export type BlockType = keyof BlockProps;

export type BlockOf<T extends BlockType> = { id: string; type: T; props: BlockProps[T] };
export type Block = { [T in BlockType]: BlockOf<T> }[BlockType];

export interface ReportDoc {
  name: string;
  color: string;
  footer: string;
  pageNumbers: boolean;
  landscape: boolean;
  /** Coluna que separa as vias: uma via do relatório para cada valor. Vazio = uma via só. */
  repeatBy: string;
  values: ManualValue[];
  calcs: Calc[];
  blocks: Block[];
}

export interface ReportInput {
  doc: ReportDoc;
  data: Dataset;
}

export const MAX_ROWS = 10_000;
