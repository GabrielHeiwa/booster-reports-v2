import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { EngineName } from '../pdf/engine.js';
import { RedisService } from '../shared/redis.service.js';
import { PDF_QUEUE, type PdfJob } from './jobs.js';

/** Situação de cada PDF do lote, um caractere por PDF. */
export const CELL = { waiting: '0', working: '1', done: '2', returned: '3', failed: '4' } as const;
export type Cell = (typeof CELL)[keyof typeof CELL];

export interface WorkerState {
  slot: number;
  /** O que está gerando agora. `null` quando está livre. */
  task: 'pdf' | 'batch' | 'screen' | null;
  done: number;
}

/** Só números: o nome do relatório e os dados de quem pediu nunca entram aqui. */
export type QueueEvent = { at: number } & (
  | { type: 'batch-started'; total: number }
  | { type: 'batch-finished'; total: number; failed: number; ms: number }
  | { type: 'screen'; ms: number; ahead: number }
  | { type: 'pdf'; slot: number; pages: number | null; ms: number; engine: EngineName }
  | { type: 'fallback'; slot: number }
  | { type: 'failed'; slot: number }
  | { type: 'returned'; index: number | null }
  | { type: 'worker-up'; slot: number }
  | { type: 'worker-down'; slot: number }
);
type NewEvent = QueueEvent extends infer E ? (E extends QueueEvent ? Omit<E, 'at'> : never) : never;

export interface Batch {
  id: string;
  total: number;
  startedAt: number;
  finishedAt: number | null;
  cells: string;
  crashUsed: boolean;
}

export interface QueueSnapshot {
  now: number;
  waiting: number;
  active: number;
  workers: WorkerState[];
  batch: Batch | null;
  events: QueueEvent[];
}

const KEY = {
  slot: (slot: number) => `board:worker:${slot}`,
  state: (slot: number) => `board:worker:${slot}:state`,
  events: 'board:events',
  batch: 'board:batch',
  cells: (id: string) => `board:batch:${id}:cells`,
  /** Existe enquanto há um lote em andamento. */
  running: 'board:batch:running',
  crash: 'board:batch:crash',
};

const MAX_WORKERS = 16;
const HEARTBEAT_TTL = 6;
const BATCH_TTL = 60 * 60;
/** Se algo muito errado impedir o fim do lote, um novo pode começar depois deste tempo. */
const RUNNING_TTL = 10 * 60;
const EVENTS = 12;

// Um PDF já terminado não muda mais, mesmo que um gerador lento termine o mesmo pedido depois.
const SET_CELL = `
local old = redis.call('GETRANGE', KEYS[1], ARGV[1], ARGV[1])
if old == '' or old == '2' or old == '4' then return 0 end
redis.call('SETRANGE', KEYS[1], ARGV[1], ARGV[2])
if ARGV[2] ~= '2' and ARGV[2] ~= '4' then return 0 end
return redis.call('HINCRBY', KEYS[2], 'finished', 1)`;

/** O quadro que a tela da fila mostra. Os geradores escrevem, a API lê. */
@Injectable()
export class QueueBoard {
  constructor(
    private readonly redis: RedisService,
    @InjectQueue(PDF_QUEUE) private readonly queue: Queue<PdfJob>,
  ) {}

  // ---- geradores ----

  /** Reserva o primeiro número livre. O mesmo gerador, ao voltar, recupera o seu. */
  async claimSlot(workerId: string): Promise<number> {
    for (let slot = 1; slot <= MAX_WORKERS; slot++) {
      const taken = await this.redis.set(KEY.slot(slot), workerId, 'EX', HEARTBEAT_TTL, 'NX');
      if (taken || (await this.redis.get(KEY.slot(slot))) === workerId) return slot;
    }
    return MAX_WORKERS + 1;
  }

  async heartbeat(workerId: string, state: WorkerState): Promise<void> {
    await this.redis
      .multi()
      .set(KEY.slot(state.slot), workerId, 'EX', HEARTBEAT_TTL)
      .set(KEY.state(state.slot), JSON.stringify(state), 'EX', HEARTBEAT_TTL)
      .exec();
  }

  async leave(slot: number): Promise<void> {
    await this.redis.del(KEY.slot(slot), KEY.state(slot));
  }

  async event(event: NewEvent): Promise<void> {
    await this.redis
      .multi()
      .lpush(KEY.events, JSON.stringify({ at: Date.now(), ...event }))
      .ltrim(KEY.events, 0, EVENTS - 1)
      .exec();
  }

  // ---- lote da demonstração ----

  /** Começa um lote, ou devolve `false` se já existe um em andamento. */
  async startBatch(id: string, total: number): Promise<boolean> {
    if (!(await this.redis.set(KEY.running, id, 'EX', RUNNING_TTL, 'NX'))) return false;
    await this.redis
      .multi()
      .del(KEY.batch, KEY.crash)
      .hset(KEY.batch, { id, total, startedAt: Date.now(), finished: 0 })
      .expire(KEY.batch, BATCH_TTL)
      .set(KEY.cells(id), CELL.waiting.repeat(total), 'EX', BATCH_TTL)
      .exec();
    await this.event({ type: 'batch-started', total });
    return true;
  }

  async cancelBatch(id: string): Promise<void> {
    await this.redis.del(KEY.running, KEY.batch, KEY.cells(id));
  }

  runningBatch(): Promise<string | null> {
    return this.redis.get(KEY.running);
  }

  async setCell(batch: string, index: number, cell: Cell): Promise<void> {
    const finished = Number(await this.redis.eval(SET_CELL, 2, KEY.cells(batch), KEY.batch, index, cell));
    if (!finished) return;
    const [id, total, startedAt] = await this.redis.hmget(KEY.batch, 'id', 'total', 'startedAt');
    if (id !== batch || finished !== Number(total)) return;
    const cells = (await this.redis.get(KEY.cells(batch))) ?? '';
    const finishedAt = Date.now();
    await this.redis.multi().hset(KEY.batch, { finishedAt }).del(KEY.running).exec();
    await this.event({
      type: 'batch-finished',
      total: finished,
      failed: cells.split(CELL.failed).length - 1,
      ms: finishedAt - Number(startedAt),
    });
  }

  /** Quantos PDFs do lote ainda não ficaram prontos. */
  async remaining(batch: string): Promise<number> {
    const cells = (await this.redis.get(KEY.cells(batch))) ?? '';
    return [...cells].filter((cell) => cell !== CELL.done && cell !== CELL.failed).length;
  }

  /** Pede que o próximo gerador a pegar um PDF do lote caia. Vale uma vez por lote. */
  async requestCrash(): Promise<boolean> {
    const id = await this.runningBatch();
    if (!id || !(await this.redis.hsetnx(KEY.batch, 'crashUsed', 1))) return false;
    await this.redis.set(KEY.crash, id, 'EX', RUNNING_TTL);
    return true;
  }

  async shouldCrash(batch: string): Promise<boolean> {
    return (await this.redis.getdel(KEY.crash)) === batch;
  }

  // ---- tela ----

  async snapshot(): Promise<QueueSnapshot> {
    const slots = Array.from({ length: MAX_WORKERS }, (_, i) => KEY.state(i + 1));
    const [states, events, batch, counts] = await Promise.all([
      this.redis.mget(slots),
      this.redis.lrange(KEY.events, 0, -1),
      this.redis.hgetall(KEY.batch),
      this.queue.getJobCounts('waiting', 'prioritized', 'delayed', 'active'),
    ]);
    const id = batch['id'];
    const cells = id ? await this.redis.get(KEY.cells(id)) : null;
    return {
      now: Date.now(),
      waiting: (counts['waiting'] ?? 0) + (counts['prioritized'] ?? 0) + (counts['delayed'] ?? 0),
      active: counts['active'] ?? 0,
      workers: states.filter((state) => state !== null).map((state) => JSON.parse(state) as WorkerState),
      events: events.map((event) => JSON.parse(event) as QueueEvent),
      batch:
        id && cells
          ? {
              id,
              cells,
              total: Number(batch['total']),
              startedAt: Number(batch['startedAt']),
              finishedAt: batch['finishedAt'] ? Number(batch['finishedAt']) : null,
              crashUsed: Boolean(batch['crashUsed']),
            }
          : null,
    };
  }
}
