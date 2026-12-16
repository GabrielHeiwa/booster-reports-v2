import { hostname } from 'node:os';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { renderDocument, type ReportInput, sampleRomaneio } from '@booster/core';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PdfRenderer, type RenderedPdf } from '../pdf/pdf-renderer.js';
import { type Charge, LimitsService } from '../pdfs/limits.service.js';
import { PrismaService } from '../shared/prisma.service.js';
import { StorageService } from '../shared/storage.service.js';
import { type DemoJob, parseDemoJobId, PDF_QUEUE, type PdfJob } from './jobs.js';
import { CELL, QueueBoard, type WorkerState } from './queue-board.service.js';

const decompress = promisify(gunzip);
const HEARTBEAT = 2_000;
const DEMO_ROWS = 1_000;

/**
 * Gera um PDF por vez. O pedido fica preso a este gerador por 15 s, renovados enquanto ele está
 * vivo; se ele cair, outro percebe em poucos segundos e o pedido volta para a fila.
 */
@Processor(PDF_QUEUE, { concurrency: 1, lockDuration: 15_000, stalledInterval: 5_000, maxStalledCount: 2 })
export class PdfProcessor extends WorkerHost implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PdfProcessor.name);
  private readonly workerId = hostname();
  private readonly state: WorkerState = { slot: 0, task: null, done: 0 };
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly renderer: PdfRenderer,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly limits: LimitsService,
    private readonly board: QueueBoard,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    this.state.slot = await this.board.claimSlot(this.workerId);
    await this.show(null);
    this.timer = setInterval(() => void this.show().catch(() => {}), HEARTBEAT);
    await this.board.event({ type: 'worker-up', slot: this.state.slot });
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.worker.close();
    await this.renderer.close();
    await this.board.leave(this.state.slot);
  }

  async process(job: Job<PdfJob>): Promise<void> {
    const { data } = job;
    try {
      if (data.kind === 'pdf') await this.generate(data.id);
      else await this.demonstrate(data, job.timestamp);
    } finally {
      await this.show(null);
    }
  }

  private async generate(id: string): Promise<void> {
    const pdf = await this.prisma.pdf.findUnique({ where: { id } });
    // Já feito por uma tentativa anterior, ou vencido e apagado enquanto esperava.
    if (pdf?.status !== 'waiting') return;
    await this.show('pdf');

    const content = await decompress(await this.storage.get(StorageService.input(id)));
    const input = JSON.parse(content.toString()) as ReportInput;
    const result = await this.renderer.render(renderDocument(input), input.data.rows.length);
    const { pages, ms, engine } = result;
    await this.storage.put(StorageService.pdf(id), result.pdf, 'application/pdf');
    await this.prisma.pdf.updateMany({
      where: { id },
      data: { status: 'done', pages, engine, renderMs: ms, finishedAt: new Date() },
    });
    // Se não apagar agora, a limpeza apaga junto com o PDF.
    await this.storage.remove([StorageService.input(id)]).catch(() => {});
    await this.finished(result);
    await this.board.event({ type: 'pdf', slot: this.state.slot, pages, ms, engine });
  }

  private async demonstrate({ batch, index }: DemoJob, requestedAt: number): Promise<void> {
    const alone = index < 0;
    await this.show(alone ? 'screen' : 'batch');
    if (!alone) {
      await this.board.setCell(batch, index, CELL.working);
      if (await this.board.shouldCrash(batch)) {
        await this.board.event({ type: 'worker-down', slot: this.state.slot });
        process.kill(process.pid, 'SIGKILL');
      }
    }
    const number = String(index + 1).padStart(6, '0');
    const result = await this.renderer.render(renderDocument(sampleRomaneio(DEMO_ROWS, number)), DEMO_ROWS);
    await this.finished(result);
    if (alone) {
      const ahead = await this.board.remaining(batch);
      await this.board.event({ type: 'screen', ms: Date.now() - requestedAt, ahead });
    } else {
      await this.board.setCell(batch, index, CELL.done);
    }
  }

  private async finished({ fallback }: RenderedPdf): Promise<void> {
    this.state.done++;
    if (fallback) await this.board.event({ type: 'fallback', slot: this.state.slot });
  }

  private async show(task = this.state.task): Promise<void> {
    this.state.task = task;
    await this.board.heartbeat(this.workerId, this.state);
  }

  /** Um gerador caiu com este pedido na mão. O BullMQ já o colocou de volta na fila. */
  @OnWorkerEvent('stalled')
  async onStalled(jobId: string): Promise<void> {
    const demo = parseDemoJobId(jobId);
    if (demo) await this.board.setCell(demo.batch, demo.index, CELL.returned);
    await this.board.event({ type: 'returned', index: demo ? demo.index : null });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<PdfJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    this.logger.error(`Pedido ${job.id} falhou na tentativa ${job.attemptsMade}: ${error.message}`);
    const { data } = job;
    // O BullMQ só preenche `finishedOn` quando não vai tentar de novo.
    const final = Boolean(job.finishedOn);
    if (data.kind === 'demo' && data.index >= 0) {
      await this.board.setCell(data.batch, data.index, final ? CELL.failed : CELL.returned);
    }
    if (!final) return;
    await this.board.event({ type: 'failed', slot: this.state.slot });
    if (data.kind === 'pdf') await this.giveUp(data.id);
  }

  /** Acabaram as tentativas: avisa quem espera e devolve o que foi descontado do limite. */
  private async giveUp(id: string): Promise<void> {
    const { count } = await this.prisma.pdf.updateMany({
      where: { id, status: 'waiting' },
      data: { status: 'failed', finishedAt: new Date() },
    });
    if (!count) return;
    const { charge } = await this.prisma.pdf.findUniqueOrThrow({ where: { id } });
    await this.limits.giveBack(charge as unknown as Charge);
    await this.storage.remove([StorageService.input(id)]);
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(error.message);
  }
}
