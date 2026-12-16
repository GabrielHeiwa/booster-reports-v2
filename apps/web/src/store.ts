import {
  applyMapping,
  type Block,
  type BlockProps,
  type BlockType,
  createBlock,
  type Dataset,
  formatDecimal,
  type MappingItem,
  newId,
  parseFile,
  ReadError,
  type ReportDoc,
  type ReportInput,
  suggestMapping,
} from '@booster/core';
import { create } from 'zustand';
import { api, ApiError, type Session } from './api.js';
import { go } from './route.js';

/** Relatório aberto. `key` diz se duas versões do histórico são do mesmo relatório. */
export interface Open extends ReportInput {
  key: string;
}

export interface Pending {
  incoming: Dataset;
  originalRows: number;
  mapping: MappingItem[];
}

interface State {
  report: Open | null;
  /** O que a folha desenha. Segue `report`, com 300 ms de espera enquanto a pessoa digita. */
  preview: Open | null;
  past: Open[];
  future: Open[];
  selected: string | null;
  /** Planilha nova esperando a pessoa conferir as colunas. */
  pending: Pending | null;
  /** Código na conta de cada relatório já salvo. */
  savedIds: Record<string, string>;
  /** A última versão salva na conta. */
  saved: ReportInput | null;
  saving: boolean;
  session: Session | null;
  /** Janela de entrar aberta, e o que fazer depois. */
  login: { then?: () => void } | null;
  panel: 'data' | 'blocks';
  mobile: 'data' | 'sheet' | 'settings';
  marks: boolean;
  toast: { text: string; id: number } | null;
}

const DRAFT = 'booster-draft-1';
const HISTORY = 80;
const MERGE = 1_200;
const PREVIEW_DELAY = 300;
const MAX_FILE = 20_000_000;

interface Draft {
  report: Open;
  savedId: string | null;
  dirty: boolean;
}

function readDraft(): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

export function forgetDraft(): void {
  localStorage.removeItem(DRAFT);
}

const draft = readDraft();

export const useStore = create<State>(() => ({
  report: draft?.report ?? null,
  preview: draft?.report ?? null,
  past: [],
  future: [],
  selected: null,
  pending: null,
  savedIds: draft?.savedId ? { [draft.report.key]: draft.savedId } : {},
  saved: draft && !draft.dirty ? draft.report : null,
  saving: false,
  session: null,
  login: null,
  panel: 'data',
  mobile: 'sheet',
  marks: true,
  toast: null,
}));

const { getState: get, setState: set } = useStore;

export const isSaved = ({ report, saved }: State): boolean =>
  Boolean(report && saved && report.doc === saved.doc && report.data === saved.data);

// ---- avisos ----

let toastId = 0;
export const toast = (text: string): void => set({ toast: { text, id: ++toastId } });
export const toastError = (error: unknown): void =>
  toast(error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.');

// ---- histórico e rascunho ----

let lastKey = '';
let lastTime = 0;
let previewTimer: ReturnType<typeof setTimeout> | undefined;

function show(report: Open | null, wait = false): void {
  clearTimeout(previewTimer);
  if (wait) previewTimer = setTimeout(() => set({ preview: get().report }), PREVIEW_DELAY);
  else set({ preview: report });
}

/**
 * Toda mudança no relatório passa por aqui. Com `typing`, mudanças seguidas no mesmo lugar viram
 * um passo só no Desfazer e a folha espera a pessoa parar de digitar.
 */
function change(next: (report: Open) => Partial<Open>, typing = ''): void {
  const { report, past } = get();
  if (!report) return;
  const now = Date.now();
  const merge = typing !== '' && typing === lastKey && now - lastTime < MERGE;
  lastKey = typing;
  lastTime = now;
  const changed = { ...report, ...next(report) };
  set({ report: changed, past: merge ? past : [...past, report].slice(-HISTORY), future: [] });
  show(changed, typing !== '');
}

function travel(from: 'past' | 'future', to: 'past' | 'future'): void {
  const state = get();
  const target = state[from].at(-1);
  if (!target || !state.report) return;
  lastKey = '';
  set({
    report: target,
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], state.report],
    selected: target.doc.blocks.some((block) => block.id === state.selected) ? state.selected : null,
    pending: null,
  });
  show(target);
}
export const undo = (): void => travel('past', 'future');
export const redo = (): void => travel('future', 'past');

let draftTimer: ReturnType<typeof setTimeout> | undefined;
let draftWarned = false;
function writeDraft(): void {
  clearTimeout(draftTimer);
  const state = get();
  if (!state.report) return;
  const value: Draft = {
    report: state.report,
    savedId: state.savedIds[state.report.key] ?? null,
    dirty: !isSaved(state),
  };
  try {
    localStorage.setItem(DRAFT, JSON.stringify(value));
  } catch {
    if (!draftWarned) toast('Este relatório é grande demais para o rascunho automático. Salve na sua conta.');
    draftWarned = true;
  }
}
useStore.subscribe((state, before) => {
  if (state.report === before.report && state.saved === before.saved) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 500);
});
addEventListener('pagehide', writeDraft);

// ---- abrir ----

/** Abre outro relatório. O anterior continua no Desfazer. */
export function open(input: ReportInput, savedId?: string): void {
  const { report: before, past, savedIds } = get();
  const report: Open = { key: newId(), doc: input.doc, data: input.data };
  lastKey = '';
  set({
    report,
    past: before ? [...past, before].slice(-HISTORY) : past,
    future: [],
    selected: null,
    pending: null,
    panel: input.doc.blocks.length ? 'data' : 'blocks',
    mobile: 'sheet',
    ...(savedId && { savedIds: { ...savedIds, [report.key]: savedId }, saved: report }),
  });
  show(report);
  go('editor');
}

// ---- relatório ----

export const setDoc = (part: Partial<ReportDoc>, typing?: string): void =>
  change(({ doc }) => ({ doc: { ...doc, ...part } }), typing);

export const setColumnType = (index: number, type: Dataset['columns'][number]['type']): void =>
  change(({ data }) => ({
    data: { ...data, columns: data.columns.map((column, i) => (i === index ? { ...column, type } : column)) },
  }));

// ---- blocos ----

export const select = (id: string | null): void => set({ selected: id });

const setBlocks = (next: (blocks: Block[]) => Block[], typing?: string): void =>
  change(({ doc }) => ({ doc: { ...doc, blocks: next(doc.blocks) } }), typing);

export function setProps<T extends BlockType>(id: string, props: Partial<BlockProps[T]>, typing?: string): void {
  setBlocks(
    (blocks) =>
      blocks.map((block) => (block.id === id ? ({ ...block, props: { ...block.props, ...props } } as Block) : block)),
    typing && id + typing,
  );
}

/** Sem posição, entra depois do bloco escolhido, ou no fim da folha. */
export function addBlock(type: BlockType, at?: number): void {
  const { report, selected } = get();
  if (!report) return;
  const { blocks } = report.doc;
  const current = blocks.findIndex((block) => block.id === selected);
  const position = at ?? (current < 0 ? blocks.length : current + 1);
  const block = createBlock(type, report.doc, report.data);
  setBlocks((list) => list.toSpliced(position, 0, block));
  set({ selected: block.id, mobile: 'sheet' });
}

export function duplicateBlock(id: string): void {
  const copy = newId();
  setBlocks((blocks) =>
    blocks.flatMap((block) => (block.id === id ? [block, { ...structuredClone(block), id: copy }] : [block])),
  );
  set({ selected: copy });
}

export function removeBlock(id: string): void {
  setBlocks((blocks) => blocks.filter((block) => block.id !== id));
  set({ selected: null });
  toast('Bloco excluído. Use Desfazer para voltar.');
}

/** `at` é a posição na lista antes da mudança. */
export function moveBlock(id: string, at: number): void {
  const blocks = get().report?.doc.blocks ?? [];
  const from = blocks.findIndex((block) => block.id === id);
  if (from < 0 || at < 0 || at > blocks.length || at === from || at === from + 1) return;
  setBlocks((list) => list.toSpliced(at, 0, list[from]!).toSpliced(at < from ? from + 1 : from, 1));
  set({ selected: id });
}

export function shiftBlock(id: string, by: -1 | 1): void {
  const from = get().report?.doc.blocks.findIndex((block) => block.id === id) ?? -1;
  moveBlock(id, by < 0 ? from - 1 : from + 2);
}

// ---- planilha ----

export async function readSheet(file: File | undefined): Promise<void> {
  const { report } = get();
  if (!file || !report) return;
  if (file.size > MAX_FILE) return toast('A planilha passa de 20 MB. Divida em partes menores.');
  try {
    const { data, originalRows } = parseFile(await file.arrayBuffer(), file.name);
    const mapping = suggestMapping(report.doc, report.data, data);
    set({ pending: { incoming: data, originalRows, mapping }, panel: 'data', mobile: 'data' });
    if (!mapping.length) useSheet();
  } catch (error) {
    toast(
      error instanceof ReadError
        ? error.message
        : 'Não conseguimos ler o arquivo. Tente salvar de novo como CSV.',
    );
  }
}

export function mapColumn(index: number, column: string): void {
  const { pending } = get();
  if (!pending) return;
  const mapping = pending.mapping.map((item, i) => {
    if (i === index) return { ...item, column };
    // Uma coluna da planilha não pode virar duas colunas do relatório.
    return column && item.column === column && item.kind === 'column' ? { ...item, column: '' } : item;
  });
  set({ pending: { ...pending, mapping } });
}

export const cancelSheet = (): void => set({ pending: null });

export function useSheet(): void {
  const { pending } = get();
  if (!pending) return;
  change(({ doc, data }) => applyMapping(doc, data, pending.incoming, pending.mapping));
  set({ pending: null, mobile: 'sheet' });
  toast(`${formatDecimal(pending.incoming.rows.length, 0, 0)} linhas no relatório`);
}

// ---- conta ----

export async function loadSession(): Promise<void> {
  try {
    set({ session: await api.session() });
  } catch {
    // Sem sessão a tela funciona igual, só não salva na conta.
  }
}

export async function logout(): Promise<void> {
  try {
    await api.logout();
    set({ saved: null, savedIds: {} });
    await loadSession();
  } catch (error) {
    toastError(error);
  }
}

export async function save(): Promise<void> {
  const { report, savedIds, session, saving } = get();
  if (!report || saving) return;
  if (!session?.user) return set({ login: { then: () => void save() } });
  set({ saving: true });
  try {
    const input = { doc: report.doc, data: report.data };
    const id = savedIds[report.key];
    // Se o relatório foi excluído em outra aba, salva como novo em vez de falhar.
    const updated = id
      ? await api.updateReport(id, input).catch((error) => {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        })
      : null;
    const result = updated ?? (await api.createReport(input));
    set((state) => ({ saved: report, savedIds: { ...state.savedIds, [report.key]: result.id } }));
    toast('Salvo na sua conta');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await loadSession();
      set({ login: { then: () => void save() } });
    } else toastError(error);
  } finally {
    set({ saving: false });
  }
}
