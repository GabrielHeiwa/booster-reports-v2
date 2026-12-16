import { z } from 'zod';
import type { ReportInput } from './types.js';
import { MAX_ROWS } from './types.js';

/**
 * Conferência do que chega de fora. O servidor nunca recebe HTML: recebe esta estrutura, confere e
 * desenha ele mesmo.
 */
const name = z.string().trim().min(1).max(120);
const line = z.string().max(500);
const long = z.string().max(10_000);
const columnType = z.enum(['text', 'number', 'weight', 'money']);
const image = z.union([
  z.literal(''),
  z
    .string()
    .max(2_800_000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
]);

const block = <T extends string, P extends z.ZodRawShape>(type: T, props: P) =>
  z.object({ id: z.string().max(40), type: z.literal(type), props: z.object(props) });

const blockSchema = z.discriminatedUnion('type', [
  block('header', { title: line, subtitle: line, side: line, logo: image }),
  block('text', { text: long, size: z.enum(['normal', 'title', 'small']) }),
  block('fields', {
    fields: z.array(name).max(40),
    perRow: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  }),
  block('table', { columns: z.array(name).max(40), groupBy: z.string().max(120), totals: z.boolean() }),
  block('chart', {
    title: line,
    category: z.string().max(120),
    value: z.string().max(120),
    shape: z.enum(['bars', 'columns']),
    order: z.enum(['value', 'sheet']),
  }),
  block('columns', { left: long, right: long }),
  block('signature', { labels: line }),
  block('code', { text: line, kind: z.enum(['code128', 'qr']), align: z.enum(['left', 'center', 'right']) }),
  block('image', { src: image, width: z.number().min(5).max(100) }),
  block('pageBreak', {}),
]);

export const docSchema = z.object({
  name: z.string().trim().max(120),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  footer: line,
  pageNumbers: z.boolean(),
  landscape: z.boolean(),
  repeatBy: z.string().max(120),
  values: z.array(z.object({ name, value: z.string().max(2_000), column: name.optional() })).max(60),
  calcs: z
    .array(z.object({ name, a: name, op: z.enum(['+', '-', '*', '/']), b: name, type: columnType }))
    .max(30),
  blocks: z.array(blockSchema).max(100),
});

export const datasetSchema = z
  .object({
    file: z.string().max(255),
    example: z.boolean(),
    columns: z.array(z.object({ name, type: columnType })).min(1).max(60),
    rows: z.array(z.array(z.string().max(2_000)).max(60)).max(MAX_ROWS),
  })
  .refine((data) => data.rows.every((row) => row.length === data.columns.length), {
    message: 'Há linhas com quantidade de colunas diferente do título.',
  });

export const reportInputSchema = z.object({ doc: docSchema, data: datasetSchema });

// Se os tipos e a conferência saírem de sincronia, a compilação quebra aqui.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const schemaMatchesTypes: Same<z.infer<typeof reportInputSchema>, ReportInput> = true;
